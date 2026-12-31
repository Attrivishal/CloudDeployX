import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Queue } from 'bullmq';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './index.js';
import { createRedisClient } from './jobs/connection.js';
import { createBullMqRepoAnalysisQueue, createRepoAnalysisQueue } from './jobs/repo-analysis-queue.js';
import {
  createRepoAnalysisWorker,
  recoverStaleProcessingJobs
} from './jobs/repo-analysis-worker.js';
import { createPrismaRepositories } from './repositories/prisma.js';

const LIVE_DB_URL = process.env.DATABASE_URL || '';
const LIVE_REDIS_URL = process.env.REDIS_URL || '';
const DATA_DIR = path.resolve(process.cwd(), '../../data');

async function waitForStatus(
  fn: () => Promise<string | undefined>,
  target: string,
  timeoutMs = 15_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await fn();
    if (status === target) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for status '${target}'`);
}

async function cleanupQueue(queueName: string, redisUrl: string): Promise<void> {
  const connection = createRedisClient(redisUrl);
  const q = new Queue(queueName, { connection });
  await q.obliterate({ force: true }).catch(() => undefined);
  await q.close();
  await connection.quit().catch(() => connection.disconnect());
}

describe.skipIf(!LIVE_DB_URL || !LIVE_REDIS_URL)(
  'Task B: BullMQ + Redis 7 + PostgreSQL 16 Live Integration',
  () => {
    it('fails closed in production when REDIS_URL is missing', () => {
      expect(() => createRepoAnalysisQueue('production', undefined)).toThrow(/REDIS_URL/i);
    });

    it('queues, deduplicates active jobs, processes via worker, persists findings across API restart, and allows re-scan after completion', async () => {
      const queueName = `rr-b-main-${crypto.randomUUID().slice(0, 8)}`;
      const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-b-up-'));
      const repos = createPrismaRepositories(LIVE_DB_URL);
      const queue = createBullMqRepoAnalysisQueue(LIVE_REDIS_URL, {
        queueName,
        attempts: 2,
        backoffDelayMs: 100
      });

      const email = `bullmq-${crypto.randomUUID()}@example.com`;
      let userId = '';
      let repoId = '';
      let token = '';

      try {
        const { app } = createApp({
          dataDir: DATA_DIR,
          storageDir: tmpStorage,
          repos,
          repoQueue: queue
        });

        const reg = await request(app).post('/api/v1/auth/register').send({
          email,
          password: 'strong-password-123',
          fullName: 'BullMQ Test User'
        });
        expect(reg.status).toBe(201);
        userId = reg.body.data.user.id;
        token = reg.body.data.token;

        const createRes = await request(app)
          .post('/api/v1/repositories')
          .set('Authorization', `Bearer ${token}`)
          .send({ url: 'https://github.com/Attrivishal/CloudDeployX' });
        expect(createRes.status).toBe(201);
        repoId = createRes.body.data.id;

        // First enqueue (no worker yet — simulates durable queue surviving API before worker picks up)
        const first = await request(app)
          .post(`/api/v1/repositories/${repoId}/analyze`)
          .set('Authorization', `Bearer ${token}`)
          .send({ runValidators: false });
        expect(first.status).toBe(202);
        expect(first.body.data.status).toBe('queued');
        expect(first.body.data.duplicate).toBe(false);
        expect(first.body.data.jobId).toBe(`repo-analysis-${repoId}`);
        expect(first.body.meta.queueMode).toBe('bullmq_redis');

        // Duplicate submission while active/waiting MUST be deduplicated
        const dup = await request(app)
          .post(`/api/v1/repositories/${repoId}/analyze`)
          .set('Authorization', `Bearer ${token}`)
          .send({ runValidators: false });
        expect(dup.status).toBe(202);
        expect(dup.body.data.duplicate).toBe(true);
        expect(dup.body.data.jobId).toBe(first.body.data.jobId);

        // Start a worker with a deterministic mock executor (no external network flakiness)
        const worker = createRepoAnalysisWorker({
          redisUrl: LIVE_REDIS_URL,
          repoStore: repos.repositories,
          queueName,
          concurrency: 1,
          timeoutMs: 10_000,
          executor: async () => ({
            findings: [
              {
                id: 'f-1',
                skillId: 'docker-containers',
                category: 'docker',
                severity: 'info',
                title: 'Dockerfile detected',
                filePath: 'Dockerfile',
                detectionMethod: 'static_inspection',
                evidenceLevel: 'structurally_inspected',
                validatorName: null,
                validatorVersion: null,
                validationResult: 'not_applicable',
                excerpt: 'FROM node:22-alpine',
                explanation: 'Multi-stage build present.',
                remediation: 'Pin image digest.',
                timestamp: new Date().toISOString()
              }
            ],
            evidence: [
              {
                id: 'ev-1',
                skillId: 'docker-containers',
                source: 'github',
                location: 'Dockerfile',
                excerpt: 'Multi-stage build present.',
                validationMethod: 'static',
                validationResult: 'not_applicable',
                strength: 'explicit',
                timestamp: new Date().toISOString()
              }
            ],
            languages: ['TypeScript', 'Dockerfile'],
            fileCount: 18
          })
        });

        try {
          await waitForStatus(async () => {
            const r = await repos.repositories.findById(repoId);
            return r?.status;
          }, 'completed');
        } finally {
          await worker.close();
        }

        // Simulate full API restart with a fresh PrismaClient
        const freshRepos = createPrismaRepositories(LIVE_DB_URL);
        try {
          const { app: restartedApp } = createApp({
            dataDir: DATA_DIR,
            storageDir: tmpStorage,
            repos: freshRepos,
            repoQueue: queue
          });

          const findingsRes = await request(restartedApp)
            .get(`/api/v1/repositories/${repoId}/findings`)
            .set('Authorization', `Bearer ${token}`);
          expect(findingsRes.status).toBe(200);
          expect(findingsRes.body.data.status).toBe('completed');
          expect(findingsRes.body.data.findings.length).toBe(1);
          expect(findingsRes.body.data.evidence.length).toBe(1);

          const statusRes = await request(restartedApp)
            .get(`/api/v1/repositories/${repoId}/status`)
            .set('Authorization', `Bearer ${token}`);
          expect(statusRes.status).toBe(200);
          expect(statusRes.body.data.lastJobId).toBe(`repo-analysis-${repoId}`);
        } finally {
          await freshRepos.disconnect();
        }

        // Legitimate subsequent re-scan MUST succeed after completion (not blocked by dedup!)
        const rescan = await request(app)
          .post(`/api/v1/repositories/${repoId}/analyze`)
          .set('Authorization', `Bearer ${token}`)
          .send({ runValidators: false });
        expect(rescan.status).toBe(202);
        expect(rescan.body.data.duplicate).toBe(false);
      } finally {
        await queue.close();
        await cleanupQueue(queueName, LIVE_REDIS_URL);
        if (userId) await repos.prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
        await repos.disconnect();
        fs.rmSync(tmpStorage, { recursive: true, force: true });
      }
    });

    it('retries transient failures, persists permanent failures, enforces worker ownership, times out hung jobs, and recovers stale processing jobs', async () => {
      const queueName = `rr-b-rel-${crypto.randomUUID().slice(0, 8)}`;
      const repos = createPrismaRepositories(LIVE_DB_URL);
      const queue = createBullMqRepoAnalysisQueue(LIVE_REDIS_URL, {
        queueName,
        attempts: 2,
        backoffDelayMs: 100
      });

      const userId = crypto.randomUUID();
      const email = `bullmq-rel-${crypto.randomUUID()}@example.com`;
      const retryRepoId = crypto.randomUUID();
      const permFailRepoId = crypto.randomUUID();
      const victimRepoId = crypto.randomUUID();
      const staleRepoId = crypto.randomUUID();

      try {
        await repos.users.create({
          id: userId,
          email,
          fullName: 'Reliability User',
          role: 'candidate',
          passwordHash: 'hash',
          createdAt: new Date().toISOString()
        });

        for (const [id, name] of [
          [retryRepoId, 'retry-repo'],
          [permFailRepoId, 'fail-repo'],
          [victimRepoId, 'victim-repo']
        ]) {
          await repos.repositories.create({
            id,
            ownerUserId: userId,
            owner: 'Attrivishal',
            name,
            url: `https://github.com/Attrivishal/${name}`,
            cloneUrl: `https://github.com/Attrivishal/${name}.git`,
            status: 'queued',
            errorMessage: null,
            findings: [],
            evidence: [],
            languages: [],
            fileCount: 0,
            lastJobId: null,
            analysisStartedAt: null,
            createdAt: new Date().toISOString(),
            lastAnalyzedAt: null
          });
        }

        // 1. Stale processing recovery test
        await repos.repositories.create({
          id: staleRepoId,
          ownerUserId: userId,
          owner: 'Attrivishal',
          name: 'stale-repo',
          url: 'https://github.com/Attrivishal/stale-repo',
          cloneUrl: 'https://github.com/Attrivishal/stale-repo.git',
          status: 'processing',
          errorMessage: null,
          findings: [],
          evidence: [],
          languages: [],
          fileCount: 0,
          lastJobId: 'old-job',
          analysisStartedAt: new Date(Date.now() - 600_000).toISOString(),
          createdAt: new Date().toISOString(),
          lastAnalyzedAt: null
        });
        const recovered = await recoverStaleProcessingJobs(repos.repositories, 60_000);
        expect(recovered).toBeGreaterThanOrEqual(1);
        expect((await repos.repositories.findById(staleRepoId))?.status).toBe('failed');

        // 2. Worker with transient failure (attempt 1 fails, attempt 2 succeeds), permanent timeout failure, and cross-user isolation
        let retryCalls = 0;
        const worker = createRepoAnalysisWorker({
          redisUrl: LIVE_REDIS_URL,
          repoStore: repos.repositories,
          queueName,
          concurrency: 2,
          timeoutMs: 300,
          executor: async ({ name }) => {
            if (name === 'retry-repo') {
              retryCalls += 1;
              if (retryCalls === 1) throw new Error('Transient network hiccup');
              return { findings: [], evidence: [], languages: ['JS'], fileCount: 3 };
            }
            if (name === 'fail-repo') {
              await new Promise((r) => setTimeout(r, 800)); // exceeds 300ms timeout
            }
            return { findings: [], evidence: [], languages: [], fileCount: 0 };
          }
        });

        try {
          await queue.enqueue({ repositoryId: retryRepoId, ownerUserId: userId, runValidators: false });
          await waitForStatus(async () => (await repos.repositories.findById(retryRepoId))?.status, 'completed');
          expect(retryCalls).toBe(2);

          await queue.enqueue({ repositoryId: permFailRepoId, ownerUserId: userId, runValidators: false });
          await waitForStatus(async () => (await repos.repositories.findById(permFailRepoId))?.status, 'failed');
          const failedRepo = await repos.repositories.findById(permFailRepoId);
          expect(failedRepo?.errorMessage).toMatch(/timed out/i);

          // Cross-user spoofed job MUST NOT modify victim repo
          await queue.enqueue({
            repositoryId: victimRepoId,
            ownerUserId: 'wrong-user-id',
            runValidators: false
          });
          await new Promise((r) => setTimeout(r, 500));
          const victim = await repos.repositories.findById(victimRepoId);
          expect(victim?.status).toBe('queued');
          expect(victim?.lastAnalyzedAt).toBeNull();
        } finally {
          await worker.close();
        }
      } finally {
        await queue.close();
        await cleanupQueue(queueName, LIVE_REDIS_URL);
        await repos.prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
        await repos.disconnect();
      }
    });

    it('handles concurrent duplicate submissions safely and drains active job on graceful shutdown', async () => {
      const queueName = `rr-b-conc-${crypto.randomUUID().slice(0, 8)}`;
      const repos = createPrismaRepositories(LIVE_DB_URL);
      const queue = createBullMqRepoAnalysisQueue(LIVE_REDIS_URL, {
        queueName,
        attempts: 2,
        backoffDelayMs: 100
      });

      const userId = crypto.randomUUID();
      const email = `bullmq-conc-${crypto.randomUUID()}@example.com`;
      const repoId = crypto.randomUUID();
      let executions = 0;

      try {
        await repos.users.create({
          id: userId,
          email,
          fullName: 'Concurrency User',
          role: 'candidate',
          passwordHash: 'hash',
          createdAt: new Date().toISOString()
        });

        await repos.repositories.create({
          id: repoId,
          ownerUserId: userId,
          owner: 'Attrivishal',
          name: 'conc-repo',
          url: 'https://github.com/Attrivishal/conc-repo',
          cloneUrl: 'https://github.com/Attrivishal/conc-repo.git',
          status: 'idle',
          errorMessage: null,
          findings: [],
          evidence: [],
          languages: [],
          fileCount: 0,
          lastJobId: null,
          analysisStartedAt: null,
          createdAt: new Date().toISOString(),
          lastAnalyzedAt: null
        });

        // Fire 5 simultaneous enqueue requests for the exact same repository
        const results = await Promise.all(
          Array.from({ length: 5 }, () =>
            queue.enqueue({ repositoryId: repoId, ownerUserId: userId, runValidators: false })
          )
        );
        expect(results.every((r) => r.jobId === `repo-analysis-${repoId}`)).toBe(true);

        const worker = createRepoAnalysisWorker({
          redisUrl: LIVE_REDIS_URL,
          repoStore: repos.repositories,
          queueName,
          concurrency: 2,
          timeoutMs: 5_000,
          executor: async () => {
            executions += 1;
            await new Promise((r) => setTimeout(r, 400));
            return { findings: [], evidence: [], languages: ['TS'], fileCount: 7 };
          }
        });

        // Wait until processing begins, then trigger graceful worker.close() while job is active
        await waitForStatus(async () => (await repos.repositories.findById(repoId))?.status, 'processing');
        await worker.close();

        // Active job must have drained and persisted cleanly before shutdown returned
        const afterShutdown = await repos.repositories.findById(repoId);
        expect(executions).toBe(1);
        expect(afterShutdown?.status).toBe('completed');
        expect(afterShutdown?.fileCount).toBe(7);

        // Subsequent legitimate re-scan after completion must succeed
        const rescan = await queue.enqueue({ repositoryId: repoId, ownerUserId: userId, runValidators: false });
        expect(rescan.duplicate).toBe(false);
      } finally {
        await queue.close();
        await cleanupQueue(queueName, LIVE_REDIS_URL);
        await repos.prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
        await repos.disconnect();
      }
    });
  }
);
