import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  analyzeLocalRepository,
  analyzeRepositoryToEvidence,
  parseGithubRepoUrl
} from '@roleready/technical-analyzer';
import { evaluateAssessment } from '@roleready/assessment-engine';
import { createApp } from './index.js';
import { createInMemoryRepoAnalysisQueue } from './jobs/repo-analysis-queue.js';
import { createInMemoryRepositories } from './repositories/index.js';

const DATA_DIR = path.resolve(process.cwd(), '../../data');

function makeFixture(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-p4-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

describe('Phase 4: Technical Analyzer & GitHub Integration', () => {
  const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-p4-up-'));
  const { app, roles, taxonomy } = createApp({
    dataDir: DATA_DIR,
    storageDir: tmpStorage,
    repos: createInMemoryRepositories(),
    repoQueue: createInMemoryRepoAnalysisQueue()
  });
  const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));

  it('strictly allowlists GitHub HTTPS URLs and rejects SSRF targets', () => {
    expect(parseGithubRepoUrl('Attrivishal/CloudDeployX').cloneUrl).toBe('https://github.com/Attrivishal/CloudDeployX.git');
    expect(parseGithubRepoUrl('https://github.com/Attrivishal/CloudDeployX').owner).toBe('Attrivishal');
    expect(() => parseGithubRepoUrl('http://127.0.0.1:8080/repo')).toThrow();
    expect(() => parseGithubRepoUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => parseGithubRepoUrl('https://evil.example.com/owner/repo')).toThrow();
    expect(() => parseGithubRepoUrl('git@github.com:owner/repo.git')).toThrow();
  });

  it('detects intentionally insecure configs and redacts hardcoded secrets and K8s Secrets', () => {
    const secretValue = 'AKIA1234567890SECRET';
    const fixture = makeFixture({
      'Dockerfile': 'FROM node:latest\nUSER root\nCMD ["node", "index.js"]\n',
      '.github/workflows/ci.yml': 'name: CI\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@main\n      - run: echo "${{ github.event.issue.title }}"\n',
      'k8s/deploy.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n',
      'k8s/secret.yaml': 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: db\nstringData:\n  password: super-secret-value\n',
      'config.js': `const key = "${secretValue}";\n`
    });
    try {
      const report = analyzeLocalRepository(fixture, { runValidators: false });
      const serialized = JSON.stringify(report);

      // Must NEVER leak raw secret values
      expect(serialized).not.toContain(secretValue);
      expect(serialized).not.toContain('super-secret-value');
      expect(report.findings.some((f) => f.category === 'security' && f.severity === 'critical')).toBe(true);
      expect(report.findings.some((f) => f.category === 'docker' && f.explanation.includes('unpinnedBase=true'))).toBe(true);
      expect(report.findings.some((f) => f.category === 'cicd' && f.explanation.includes('script injection'))).toBe(true);
      expect(report.findings.some((f) => f.category === 'kubernetes' && f.explanation.includes('probes'))).toBe(true);
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true });
    }
  });

  it('analyzes Terraform fixture with real terraform fmt check and feeds assessment-engine', () => {
    const fixture = makeFixture({
      'infra/main.tf': 'terraform {\n  required_version = ">= 1.5.0"\n}\n',
      'infra/variables.tf': 'variable "env" {\n  type = string\n}\n'
    });
    try {
      const { report, evidence } = analyzeRepositoryToEvidence(fixture, 'fixture/tf-demo', { runValidators: true });
      const fmtFinding = report.findings.find((f) => f.validatorName === 'terraform-fmt');
      expect(fmtFinding).toBeDefined();
      expect(['passed', 'failed', 'not_run']).toContain(fmtFinding!.validationResult);

      const devopsRole = roles.find((r) => r.role_id === 'junior-devops-engineer')!;
      const assessment = evaluateAssessment(devopsRole, evidence, skillNames);
      expect(assessment.overallScore).toBeGreaterThan(0);
      expect(assessment.findings.find((f) => f.skillId === 'terraform-iac')?.evidenceCount).toBeGreaterThan(0);
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true });
    }
  });

  it('enforces auth, SSRF checks, and ownership on /api/v1/repositories/*', async () => {
    const unauth = await request(app).post('/api/v1/repositories').send({ url: 'Attrivishal/CloudDeployX' });
    expect(unauth.status).toBe(401);

    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'repo-alice@example.com',
      password: 'strong-password-123',
      fullName: 'Alice Repo'
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'repo-bob@example.com',
      password: 'strong-password-456',
      fullName: 'Bob Repo'
    });
    const tokenA = regA.body.data.token as string;
    const tokenB = regB.body.data.token as string;

    const ssrf = await request(app)
      .post('/api/v1/repositories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'http://169.254.169.254/latest/meta-data' });
    expect(ssrf.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/repositories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'https://github.com/Attrivishal/CloudDeployX' });
    expect(created.status).toBe(201);
    const repoId = created.body.data.id as string;

    const bobGet = await request(app).get(`/api/v1/repositories/${repoId}`).set('Authorization', `Bearer ${tokenB}`);
    expect(bobGet.status).toBe(403);

    const aliceStatus = await request(app).get(`/api/v1/repositories/${repoId}/status`).set('Authorization', `Bearer ${tokenA}`);
    expect(aliceStatus.status).toBe(200);
    expect(aliceStatus.body.data.status).toBe('idle');

    const aliceFindings = await request(app).get(`/api/v1/repositories/${repoId}/findings`).set('Authorization', `Bearer ${tokenA}`);
    expect(aliceFindings.status).toBe(200);
    expect(Array.isArray(aliceFindings.body.data.findings)).toBe(true);
  });
});
