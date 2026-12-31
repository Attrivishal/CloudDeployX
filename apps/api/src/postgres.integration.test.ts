import crypto from 'node:crypto';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRoleCatalogue, loadSkillTaxonomy } from '@roleready/role-engine';
import { evaluateAssessment } from '@roleready/assessment-engine';
import { createPrismaRepositories } from './repositories/prisma.js';

const LIVE_DB_URL = process.env.DATABASE_URL || '';
const DATA_DIR = path.resolve(process.cwd(), '../../data');

describe.skipIf(!LIVE_DB_URL)('PostgreSQL Live Integration & Restart Persistence', () => {
  it('persists user, repository, assessment, findings, and recommendations across client restart', async () => {
    const uniqueEmail = `pg-test-${crypto.randomUUID()}@example.com`;
    const userId = crypto.randomUUID();
    const repoId = crypto.randomUUID();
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
      const output = evaluateAssessment(role, [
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
      ], skillNames);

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
});
