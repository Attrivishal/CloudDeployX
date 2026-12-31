import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  loadRoleCatalogue,
  loadSkillTaxonomy,
  matchCandidateToRole,
  parseJobDescription
} from '@roleready/role-engine';
import {
  analyzeResumeText,
  validateResumeBuffer
} from '@roleready/resume-engine';
import { createApp } from './index.js';
import { createInMemoryRepoAnalysisQueue } from './jobs/repo-analysis-queue.js';
import { createInMemoryRepositories } from './repositories/index.js';

const DATA_DIR = path.resolve(process.cwd(), '../../data');

describe('Phase 2: Role & Resume Intelligence', () => {
  const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-uploads-'));
  const { app, roles, taxonomy } = createApp({
    dataDir: DATA_DIR,
    storageDir: tmpStorage,
    repos: createInMemoryRepositories(),
    repoQueue: createInMemoryRepoAnalysisQueue()
  });

  it('loads versioned provisional roles across all 4 domains with separate AWS/Azure/GCP', () => {
    expect(roles.length).toBeGreaterThanOrEqual(20);
    const domains = new Set(roles.map((r) => r.domain));
    expect(domains).toEqual(new Set(['devops', 'cloud', 'software', 'data']));
    expect(roles.some((r) => r.role_id === 'aws-cloud-engineer')).toBe(true);
    expect(roles.some((r) => r.role_id === 'azure-cloud-engineer')).toBe(true);
    expect(roles.some((r) => r.role_id === 'gcp-cloud-engineer')).toBe(true);
    expect(roles.every((r) => r.provisional === true)).toBe(true);
  });

  it('GET /api/v1/roles filters by domain and seniority', async () => {
    const res = await request(app).get('/api/v1/roles?domain=cloud&seniority=mid');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(3); // AWS, Azure, GCP
  });

  it('GET /api/v1/roles/:id returns role details and 404 for unknown role', async () => {
    const ok = await request(app).get('/api/v1/roles/junior-devops-engineer');
    expect(ok.status).toBe(200);
    expect(ok.body.data.title).toBe('Junior DevOps Engineer');

    const missing = await request(app).get('/api/v1/roles/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.success).toBe(false);
  });

  async function registerAndGetToken(email: string, fullName: string): Promise<string> {
    const res = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'strong-password-123',
      fullName
    });
    expect(res.status).toBe(201);
    return res.body.data.token as string;
  }

  it('POST /api/v1/job-descriptions distinguishes required vs preferred skills and seniority', async () => {
    const token = await registerAndGetToken('jd-phase2@example.com', 'JD Tester');
    const unauth = await request(app)
      .post('/api/v1/job-descriptions')
      .send({ title: 'Unauth JD', text: 'Senior DevOps Engineer with Terraform and Kubernetes' });
    expect(unauth.status).toBe(401);

    const jdText = `
      Senior DevOps Engineer
      Requirements:
      - Experience with Terraform, Docker, and GitHub Actions CI/CD pipelines.
      - Strong Kubernetes administration and Linux background.
      Nice to have:
      - Prometheus and Grafana observability is a plus.
    `;
    const res = await request(app)
      .post('/api/v1/job-descriptions')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Senior DevOps Engineer', text: jdText, roleId: 'senior-devops-engineer' });

    expect(res.status).toBe(201);
    expect(res.body.data.detectedSeniority).toBe('senior');
    const reqIds = res.body.data.requiredSkills.map((s: { skillId: string }) => s.skillId);
    const prefIds = res.body.data.preferredSkills.map((s: { skillId: string }) => s.skillId);
    expect(reqIds).toContain('terraform-iac');
    expect(reqIds).toContain('docker-containers');
    expect(prefIds).toContain('observability-monitoring');
    expect(res.body.data.roleComparison.matchScore).toBeGreaterThan(50);

    const fetched = await request(app)
      .get(`/api/v1/job-descriptions/${res.body.data.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.title).toBe('Senior DevOps Engineer');
  });

  it('rejects spoofed extension files and empty uploads via magic-byte validation', async () => {
    const token = await registerAndGetToken('resume-phase2@example.com', 'Resume Tester');
    expect(() => validateResumeBuffer(Buffer.alloc(0))).toThrow(/empty/i);
    expect(() => validateResumeBuffer(Buffer.from('not a real pdf'))).toThrow(/Unsupported or malformed/i);

    const unauth = await request(app)
      .post('/api/v1/resumes')
      .attach('file', Buffer.from('fake pdf text'), 'resume.pdf');
    expect(unauth.status).toBe(401);

    const res = await request(app)
      .post('/api/v1/resumes')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('fake pdf text'), 'resume.pdf');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('distinguishes explicit evidence, unsupported claims, missing sections, and ambiguous short aliases', () => {
    const sampleResume = `
      Skills
      Docker, Kubernetes, ts

      Projects
      Built CI/CD pipeline using GitHub Actions and deployed Node.js container with Dockerfile.
    `;
    const result = analyzeResumeText(sampleResume, taxonomy);

    const byId = Object.fromEntries(result.skills.map((s) => [s.skillId, s]));
    expect(byId['docker-containers'].evidenceKind).toBe('explicit_evidence');
    expect(byId['ci-cd-pipelines'].evidenceKind).toBe('explicit_evidence');
    expect(byId['kubernetes-orchestration'].evidenceKind).toBe('claimed_unverified');
    expect(byId['javascript-typescript'].ambiguous).toBe(false); // Node.js + ts disambiguates
    expect(result.missingSections).toEqual(expect.arrayContaining(['experience', 'education']));
    expect(result.feedback.some((f) => f.includes('Kubernetes'))).toBe(true);
  });

  it('does not equate AWS proficiency with Azure or GCP proficiency', () => {
    const awsRole = roles.find((r) => r.role_id === 'aws-cloud-engineer')!;
    const azureRole = roles.find((r) => r.role_id === 'azure-cloud-engineer')!;
    const candidate = new Set(['aws-cloud']);

    const awsMatch = matchCandidateToRole(candidate, awsRole);
    const azureMatch = matchCandidateToRole(candidate, azureRole);
    expect(awsMatch.matchScore).toBeGreaterThan(0);
    expect(azureMatch.matchScore).toBe(0);
  });

  it('does not match unrelated substrings as skills (false-positive check)', () => {
    const parsed = parseJobDescription('We build digital products and go to market quickly.', taxonomy);
    expect(parsed.requiredSkills.map((s) => s.skillId)).not.toContain('git-version-control');
  });

  it('loads taxonomy and role catalogue cleanly', () => {
    expect(loadSkillTaxonomy(DATA_DIR).skills.length).toBeGreaterThanOrEqual(20);
    expect(loadRoleCatalogue(DATA_DIR).length).toBeGreaterThanOrEqual(20);
  });

  it('fails closed in production when DATABASE_URL is missing', () => {
    const origEnv = process.env.NODE_ENV;
    const origDb = process.env.DATABASE_URL;
    const origSecret = process.env.SESSION_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.SESSION_SECRET = 'test-production-session-secret-32chars-minimum';
    delete process.env.DATABASE_URL;
    try {
      expect(() => createApp({ dataDir: DATA_DIR, storageDir: tmpStorage })).toThrow(/DATABASE_URL/i);
    } finally {
      process.env.NODE_ENV = origEnv;
      if (origDb !== undefined) process.env.DATABASE_URL = origDb;
      if (origSecret !== undefined) process.env.SESSION_SECRET = origSecret;
      else delete process.env.SESSION_SECRET;
    }
  });
});
