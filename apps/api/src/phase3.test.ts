import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ASSESSMENT_ENGINE_VERSION,
  evaluateAssessment,
  type EvidenceItem
} from '@roleready/assessment-engine';
import { analyzeResumeText } from '@roleready/resume-engine';
import { createApp } from './index.js';
import { createInMemoryRepoAnalysisQueue } from './jobs/repo-analysis-queue.js';
import { createInMemoryRepositories } from './repositories/index.js';

const DATA_DIR = path.resolve(process.cwd(), '../../data');

function ev(overrides: Partial<EvidenceItem> & { skillId: string }): EvidenceItem {
  return {
    id: 'ev-1',
    source: 'github',
    location: 'repo/file',
    excerpt: 'sample evidence',
    validationMethod: null,
    validationResult: 'not_applicable',
    strength: 'explicit',
    timestamp: '2027-01-01T00:00:00.000Z',
    ...overrides
  };
}

describe('Phase 3: Assessment Engine', () => {
  const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-p3-'));
  const { app, roles, taxonomy } = createApp({
    dataDir: DATA_DIR,
    storageDir: tmpStorage,
    repos: createInMemoryRepositories(),
    repoQueue: createInMemoryRepoAnalysisQueue()
  });
  const devopsRole = roles.find((r) => r.role_id === 'junior-devops-engineer')!;
  const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));

  it('produces deterministic, reproducible scores and identical inputHash', () => {
    const evidence = [
      ev({ skillId: 'ci-cd-pipelines', source: 'validator', location: '.github/workflows/ci.yml', validationMethod: 'actionlint', validationResult: 'passed', strength: 'verified' }),
      ev({ skillId: 'docker-containers', source: 'github', location: 'Dockerfile', strength: 'explicit' })
    ];
    const run1 = evaluateAssessment(devopsRole, evidence, skillNames);
    const run2 = evaluateAssessment(devopsRole, evidence, skillNames);

    expect(run1.assessmentVersion).toBe(ASSESSMENT_ENGINE_VERSION);
    expect(run1.inputHash).toBe(run2.inputHash);
    expect(run1.overallScore).toBe(run2.overallScore);
    expect(run1.confidenceScore).toBe(run2.confidenceScore);
  });

  it('deduplicates identical evidence so repeats cannot inflate scores', () => {
    const single = ev({ skillId: 'docker-containers', source: 'resume', location: 'resume.pdf', excerpt: 'Built Docker images' });
    const result = evaluateAssessment(devopsRole, [single, { ...single, id: 'ev-2' }, { ...single, id: 'ev-3' }], skillNames);

    expect(result.duplicateEvidenceRemoved).toBe(2);
    const dockerFinding = result.findings.find((f) => f.skillId === 'docker-containers')!;
    expect(dockerFinding.status).toBe('partially_demonstrated');
    expect(dockerFinding.evidenceCount).toBe(1);
  });

  it('distinguishes missing evidence (not_assessed) from explicit failure (not_demonstrated)', () => {
    const result = evaluateAssessment(devopsRole, [
      ev({ skillId: 'docker-containers', source: 'validator', location: 'Dockerfile', validationMethod: 'hadolint', validationResult: 'failed', strength: 'verified' })
    ], skillNames);

    const dockerFinding = result.findings.find((f) => f.skillId === 'docker-containers')!;
    const linuxFinding = result.findings.find((f) => f.skillId === 'linux-administration')!;
    expect(dockerFinding.status).toBe('not_demonstrated');
    expect(linuxFinding.status).toBe('not_assessed');
  });

  it('handles contradictory evidence by downgrading status and penalizing confidence', () => {
    const clean = evaluateAssessment(devopsRole, [
      ev({ skillId: 'ci-cd-pipelines', source: 'validator', location: 'ci.yml', validationMethod: 'actionlint', validationResult: 'passed', strength: 'verified' })
    ], skillNames);

    const contradictory = evaluateAssessment(devopsRole, [
      ev({ skillId: 'ci-cd-pipelines', source: 'validator', location: 'ci.yml', validationMethod: 'actionlint', validationResult: 'passed', strength: 'verified' }),
      ev({ skillId: 'ci-cd-pipelines', source: 'validator', location: 'deploy.yml', validationMethod: 'actionlint', validationResult: 'failed', strength: 'verified' })
    ], skillNames);

    const finding = contradictory.findings.find((f) => f.skillId === 'ci-cd-pipelines')!;
    expect(finding.status).toBe('partially_demonstrated');
    expect(finding.contradictory).toBe(true);
    expect(contradictory.contradictionCount).toBe(1);
    expect(contradictory.confidenceScore).toBeLessThan(clean.confidenceScore);
  });

  it('keeps confidence low when evidence coverage is sparse', () => {
    const result = evaluateAssessment(devopsRole, [
      ev({ skillId: 'ci-cd-pipelines', source: 'validator', location: 'ci.yml', validationResult: 'passed', strength: 'verified' })
    ], skillNames);

    expect(result.evidenceCoverage).toBeLessThan(20);
    expect(result.confidence).toBe('low');
  });

  it('integrates real resume-engine output into an end-to-end assessment', () => {
    const resumeText = `
      Skills
      Docker, Terraform, Kubernetes
      Projects
      Built GitHub Actions CI/CD pipeline and containerized Node.js app with Dockerfile on Linux.
    `;
    const resumeAnalysis = analyzeResumeText(resumeText, taxonomy);
    const mappedEvidence: EvidenceItem[] = resumeAnalysis.skills.map((s, idx) => ({
      id: `res-${idx}`,
      skillId: s.skillId,
      source: s.evidenceKind === 'claimed_unverified' ? 'user_claim' : 'resume',
      location: `resume:${s.foundInSections.join(',')}`,
      excerpt: s.supportingExcerpts[0] || '',
      validationMethod: null,
      validationResult: 'not_applicable',
      strength: s.evidenceKind === 'explicit_evidence' ? 'explicit' : 'claimed',
      timestamp: '2027-01-01T00:00:00.000Z'
    }));

    const assessment = evaluateAssessment(devopsRole, mappedEvidence, skillNames);
    expect(assessment.overallScore).toBeGreaterThan(0);
    expect(assessment.findings.find((f) => f.skillId === 'terraform-iac')?.status).toBe('claimed_unverified');
    expect(assessment.findings.find((f) => f.skillId === 'docker-containers')?.status).toBe('partially_demonstrated');
    expect(assessment.recommendations.length).toBeGreaterThan(0);
  });

  it('enforces authentication and strict candidate ownership on /api/v1/assessments/*', async () => {
    const unauth = await request(app).post('/api/v1/assessments').send({ roleId: 'junior-devops-engineer', evidence: [] });
    expect(unauth.status).toBe(401);

    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'alice@example.com',
      password: 'strong-password-123',
      fullName: 'Alice Candidate'
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'bob@example.com',
      password: 'strong-password-456',
      fullName: 'Bob Candidate'
    });
    const tokenA = regA.body.data.token as string;
    const tokenB = regB.body.data.token as string;

    const createRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        roleId: 'junior-devops-engineer',
        evidence: [
          {
            skillId: 'ci-cd-pipelines',
            source: 'validator',
            location: '.github/workflows/grade.yml',
            excerpt: 'Lint, test, build',
            validationMethod: 'github-actions',
            validationResult: 'passed',
            strength: 'verified'
          }
        ]
      });

    expect(createRes.status).toBe(201);
    expect(['in_memory_dev_mode', 'postgresql']).toContain(createRes.body.meta.persistenceMode);
    const assessmentId = createRes.body.data.id as string;

    const ownerGet = await request(app).get(`/api/v1/assessments/${assessmentId}`).set('Authorization', `Bearer ${tokenA}`);
    expect(ownerGet.status).toBe(200);

    const ownerFindings = await request(app).get(`/api/v1/assessments/${assessmentId}/findings`).set('Authorization', `Bearer ${tokenA}`);
    expect(ownerFindings.status).toBe(200);
    expect(Array.isArray(ownerFindings.body.data)).toBe(true);

    const ownerRecs = await request(app).get(`/api/v1/assessments/${assessmentId}/recommendations`).set('Authorization', `Bearer ${tokenA}`);
    expect(ownerRecs.status).toBe(200);
    expect(Array.isArray(ownerRecs.body.data)).toBe(true);

    const bobForbidden = await request(app).get(`/api/v1/assessments/${assessmentId}`).set('Authorization', `Bearer ${tokenB}`);
    expect(bobForbidden.status).toBe(403);
  });
});
