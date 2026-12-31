import { Queue } from 'bullmq';
import { createRedisClient } from './connection.js';
import type { EnqueueResult, RepoAnalysisJobData, RepoAnalysisQueue } from './types.js';

export const DEFAULT_REPO_QUEUE_NAME = 'repo-analysis';
const ACTIVE_STATES = new Set(['active', 'waiting', 'delayed', 'prioritized', 'waiting-children']);

export interface BullMqQueueOptions {
  queueName?: string;
  attempts?: number;
  backoffDelayMs?: number;
}

export function deterministicJobId(repositoryId: string): string {
  return `repo-analysis-${repositoryId}`;
}

/**
 * Durable BullMQ queue backed by Redis 7.
 * Deduplicates active/waiting jobs per repository while allowing subsequent scans after completion/failure.
 */
export function createBullMqRepoAnalysisQueue(
  redisUrl: string,
  options: BullMqQueueOptions = {}
): RepoAnalysisQueue {
  const queueName = options.queueName || DEFAULT_REPO_QUEUE_NAME;
  const attempts = options.attempts ?? 3;
  const backoffDelayMs = options.backoffDelayMs ?? 2000;

  const connection = createRedisClient(redisUrl);
  const queue = new Queue<RepoAnalysisJobData>(queueName, {
    connection,
    defaultJobOptions: {
      attempts,
      backoff: {
        type: 'exponential',
        delay: backoffDelayMs
      },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 200 }
    }
  });

  queue.on('error', (err) => {
    console.error(
      JSON.stringify({
        level: 'error',
        component: 'repo_analysis_queue',
        event: 'redis_error',
        message: err.message,
        timestamp: new Date().toISOString()
      })
    );
  });

  return {
    mode: 'bullmq_redis',

    async enqueue(data: RepoAnalysisJobData): Promise<EnqueueResult> {
      const jobId = deterministicJobId(data.repositoryId);
      const existing = await queue.getJob(jobId);

      if (existing) {
        const state = await existing.getState();
        if (ACTIVE_STATES.has(state)) {
          return { jobId, duplicate: true };
        }
        // Completed/failed terminal job: remove so legitimate re-scans can proceed cleanly.
        await existing.remove().catch(() => undefined);
      }

      const job = await queue.add('analyze-repository', data, { jobId });
      // Under concurrent requests, BullMQ returns the already-active job for the same jobId.
      const stateAfterAdd = await job.getState();
      if (stateAfterAdd === 'active') {
        return { jobId: job.id || jobId, duplicate: true };
      }
      return { jobId: job.id || jobId, duplicate: false };
    },

    async getJobState(jobId: string): Promise<string | null> {
      const job = await queue.getJob(jobId);
      if (!job) return null;
      return job.getState();
    },

    async ping(): Promise<boolean> {
      const reply = await connection.ping();
      return reply === 'PONG';
    },

    async close(): Promise<void> {
      await queue.close();
      await connection.quit().catch(() => connection.disconnect());
    }
  };
}

/**
 * Strictly development/test in-memory queue stub when REDIS_URL is not configured.
 * Production fails closed before this function is ever reachable.
 */
export function createInMemoryRepoAnalysisQueue(): RepoAnalysisQueue {
  const jobs = new Map<string, string>();
  return {
    mode: 'in_memory_dev_mode',
    async enqueue(data: RepoAnalysisJobData): Promise<EnqueueResult> {
      const jobId = deterministicJobId(data.repositoryId);
      if (jobs.get(jobId) === 'waiting' || jobs.get(jobId) === 'active') {
        return { jobId, duplicate: true };
      }
      jobs.set(jobId, 'waiting');
      return { jobId, duplicate: false };
    },
    async getJobState(jobId: string): Promise<string | null> {
      return jobs.get(jobId) || null;
    },
    async close(): Promise<void> {
      jobs.clear();
    }
  };
}

/**
 * Selects the queue implementation based on NODE_ENV and REDIS_URL.
 * Production fails closed if REDIS_URL is absent.
 */
export function createRepoAnalysisQueue(
  nodeEnv: string,
  redisUrl?: string,
  options?: BullMqQueueOptions
): RepoAnalysisQueue {
  if (nodeEnv === 'production' && !redisUrl) {
    throw new Error('REDIS_URL is required in production mode. In-memory queue fallback is development-only.');
  }
  if (redisUrl) {
    return createBullMqRepoAnalysisQueue(redisUrl, options);
  }
  return createInMemoryRepoAnalysisQueue();
}
