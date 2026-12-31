import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadRoleCatalogue, loadSkillTaxonomy } from '@roleready/role-engine';
import { evaluateAssessment } from '@roleready/assessment-engine';
import { createApp } from './index.js';
import { createPrismaRepositories } from './repositories/prisma.js';

const LIVE_DB_URL = process.env.DATABASE_URL || '';
const DATA_DIR = path.resolve(process.cwd(), '../../data');

describe.skipIf(!LIVE_DB_URL)('PostgreSQL Live Integration & Restart Persistence', () => {
  it('persists user, repository, resume, job description, and assessment across Prisma reconnect', async () => {
    const uniqueEmail = `pg-test-${crypto.randomUUID()}@example.com`;
    const userId = crypto.randomUUID();
    const repoId = crypto.randomUUID();
    const resumeId = crypto.randomUUID();
    const jdId = crypto.randomUUID();
    const assessmentId = crypto.randomUUID();

    // Session 1: write records
    const session1 = createPrismaRepositories(LIVE_DB_URL);
    try {
      await session1.users.create({
        id: userId,
        email: uniqueEmail,
        fullName: 'PG Integration User',
        role: 'candidate',
        passwordHash: 'scrypt$salt$hash',
        createdAt: new Date().toISOString()
      });

      // Duplicate email must fail
      await expect(
        session1.users.create({
          id: crypto.randomUUID(),
          email: uniqueEmail,
          fullName: 'Dup',
          role: 'candidate',
          passwordHash: 'scrypt$salt$hash',
          createdAt: new Date().toISOString()
        })
      ).rejects.toThrow('EMAIL_EXISTS');

      await session1.resumes.create({
        id: resumeId,
        ownerUserId: userId,
        originalName: 'candidate-cv.pdf',
        fileType: 'pdf',
        sizeBytes: 2048,
        sha256: 'deadbeef',
        storageKey: `${resumeId}.pdf`,
        extractedText: 'Experience with Docker, Terraform, and GitHub Actions.',
        createdAt: new Date().toISOString()
      });

      await session1.jobDescriptions.create({
        id: jdId,
        ownerUserId: userId,
        title: 'Junior DevOps Engineer',
        rawText: 'Looking for Docker, Terraform, Linux, and CI/CD pipeline skills.',
        detectedSeniority: 'junior',
        requiredSkills: [{ skillId: 'docker-containers', name: 'Docker & Containers' }],
        preferredSkills: [{ skillId: 'terraform-iac', name: 'Terraform & IaC' }],
        roleComparison: { matchScore: 75 },
        createdAt: new Date().toISOString()
      });

      await session1.repositories.create({
        id: repoId,
        ownerUserId: userId,
        owner: 'Attrivishal',
        name: `pg-repo-${repoId.slice(0, 8)}`,
        url: `https://github.com/Attrivishal/pg-repo-${repoId.slice(0, 8)}`,
        cloneUrl: `https://github.com/Attrivishal/pg-repo-${repoId.slice(0, 8)}.git`,
        status: 'completed',
        errorMessage: null,
        findings: [],
        evidence: [],
        languages: ['TypeScript'],
        fileCount: 42,
        createdAt: new Date().toISOString(),
        lastAnalyzedAt: new Date().toISOString()
      });

      const roles = loadRoleCatalogue(DATA_DIR);
      const taxonomy = loadSkillTaxonomy(DATA_DIR);
      const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));
      const role = roles.find((r) => r.role_id === 'junior-devops-engineer')!;
      const output = evaluateAssessment(
        role,
        [
          {
            id: 'ev-pg-1',
            skillId: 'ci-cd-pipelines',
            source: 'validator',
            location: '.github/workflows/grade.yml',
            excerpt: 'passing CI',
            validationMethod: 'github-actions',
            validationResult: 'passed',
            strength: 'verified',
            timestamp: new Date().toISOString()
          }
        ],
        skillNames
      );

      await session1.assessments.create({
        id: assessmentId,
        ownerUserId: userId,
        createdAt: new Date().toISOString(),
        result: output
      });
    } finally {
      await session1.disconnect();
    }

    // Session 2: simulate full API restart with a fresh PrismaClient
    const session2 = createPrismaRepositories(LIVE_DB_URL);
    try {
      const persistedUser = await session2.users.findByEmail(uniqueEmail);
      expect(persistedUser?.id).toBe(userId);
      expect(persistedUser?.fullName).toBe('PG Integration User');

      const persistedResume = await session2.resumes.findById(resumeId);
      expect(persistedResume?.ownerUserId).toBe(userId);
      expect(persistedResume?.fileType).toBe('pdf');
      expect(persistedResume?.originalName).toBe('candidate-cv.pdf');
      expect(persistedResume?.extractedText).toContain('Terraform');
      expect((await session2.resumes.listByUser('other-user-id')).length).toBe(0);

      const persistedJd = await session2.jobDescriptions.findById(jdId);
      expect(persistedJd?.ownerUserId).toBe(userId);
      expect(persistedJd?.title).toBe('Junior DevOps Engineer');
      expect(persistedJd?.detectedSeniority).toBe('junior');
      expect(persistedJd?.requiredSkills.length).toBe(1);
      expect((await session2.jobDescriptions.listByUser('other-user-id')).length).toBe(0);

      const persistedRepos = await session2.repositories.listByUser(userId);
      expect(persistedRepos.length).toBe(1);
      expect(persistedRepos[0].fileCount).toBe(42);

      const persistedAssessment = await session2.assessments.findById(assessmentId);
      expect(persistedAssessment?.ownerUserId).toBe(userId);
      expect(persistedAssessment?.result.findings.length).toBeGreaterThan(0);
      expect(persistedAssessment?.result.recommendations.length).toBeGreaterThan(0);

      // Ownership isolation check
      expect((await session2.assessments.listByUser('other-user-id')).length).toBe(0);
    } finally {
      // Clean up test rows cleanly (never drops/resets tables or volumes)
      await session2.prisma.user.delete({ where: { id: userId } });
      await session2.disconnect();
    }
  });

  it('persists API route writes through PostgreSQL and reads them back after app reconnect', async () => {
    const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-pg-api-'));
    const email = `pg-api-${crypto.randomUUID()}@example.com`;
    const otherEmail = `pg-api-other-${crypto.randomUUID()}@example.com`;
    let userId = '';
    let otherUserId = '';
    let jdId = '';
    let assessmentId = '';
    let repoId = '';

    // App instance 1
    const repos1 = createPrismaRepositories(LIVE_DB_URL);
    try {
      const { app } = createApp({ dataDir: DATA_DIR, storageDir: tmpStorage, repos: repos1 });
      const reg = await request(app).post('/api/v1/auth/register').send({
        email,
        password: 'strong-password-123',
        fullName: 'API PG User'
      });
      expect(reg.status).toBe(201);
      userId = reg.body.data.user.id;
      const token = reg.body.data.token as string;

      const regOther = await request(app).post('/api/v1/auth/register').send({
        email: otherEmail,
        password: 'strong-password-456',
        fullName: 'API PG Other'
      });
      expect(regOther.status).toBe(201);
      otherUserId = regOther.body.data.user.id;

      const jdRes = await request(app)
        .post('/api/v1/job-descriptions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Cloud Engineer',
          text: 'AWS cloud engineer role requiring Terraform, Docker, and Kubernetes experience.',
          roleId: 'aws-cloud-engineer'
        });
      expect(jdRes.status).toBe(201);
      jdId = jdRes.body.data.id;

      const repoRes = await request(app)
        .post('/api/v1/repositories')
        .set('Authorization', `Bearer ${token}`)
        .send({ url: 'https://github.com/Attrivishal/CloudDeployX' });
      expect(repoRes.status).toBe(201);
      repoId = repoRes.body.data.id;

      const assessRes = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${token}`)
        .send({
          roleId: 'junior-devops-engineer',
          evidence: [
            {
              skillId: 'docker-containers',
              source: 'github',
              location: 'Dockerfile',
              excerpt: 'multi-stage build',
              validationMethod: 'static',
              validationResult: 'passed',
              strength: 'explicit'
            }
          ]
        });
      expect(assessRes.status).toBe(201);
      expect(assessRes.body.meta.persistenceMode).toBe('postgresql');
      assessmentId = assessRes.body.data.id;
    } finally {
      await repos1.disconnect();
    }

    // App instance 2: fresh PrismaClient simulating process restart
    const repos2 = createPrismaRepositories(LIVE_DB_URL);
    try {
      const { app } = createApp({ dataDir: DATA_DIR, storageDir: tmpStorage, repos: repos2 });

      const login = await request(app).post('/api/v1/auth/login').send({
        email,
        password: 'strong-password-123'
      });
      expect(login.status).toBe(200);
      const token = login.body.data.token as string;

      const loginOther = await request(app).post('/api/v1/auth/login').send({
        email: otherEmail,
        password: 'strong-password-456'
      });
      expect(loginOther.status).toBe(200);
      const otherToken = loginOther.body.data.token as string;

      const jdGet = await request(app)
        .get(`/api/v1/job-descriptions/${jdId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(jdGet.status).toBe(200);
      expect(jdGet.body.data.title).toBe('Cloud Engineer');

      const jdForbidden = await request(app)
        .get(`/api/v1/job-descriptions/${jdId}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(jdForbidden.status).toBe(403);

      const repoGet = await request(app)
        .get(`/api/v1/repositories/${repoId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(repoGet.status).toBe(200);
      expect(repoGet.body.data.owner).toBe('Attrivishal');

      const assessGet = await request(app)
        .get(`/api/v1/assessments/${assessmentId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(assessGet.status).toBe(200);
      expect(assessGet.body.meta.persistenceMode).toBe('postgresql');

      const assessForbidden = await request(app)
        .get(`/api/v1/assessments/${assessmentId}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(assessForbidden.status).toBe(403);
    } finally {
      if (userId) await repos2.prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
      if (otherUserId) await repos2.prisma.user.delete({ where: { id: otherUserId } }).catch(() => undefined);
      await repos2.disconnect();
      fs.rmSync(tmpStorage, { recursive: true, force: true });
    }
  });
});
