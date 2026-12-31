import { UnrecoverableError, Worker, type Job } from 'bullmq';
import {
  analyzeRepositoryToEvidence,
  cloneGithubRepoShallow
} from '@roleready/technical-analyzer';
import type { RepositoryStore } from '../repositories/types.js';
import { createRedisClient } from './connection.js';
import { DEFAULT_REPO_QUEUE_NAME } from './repo-analysis-queue.js';
import type {
  RepoAnalysisExecutionResult,
  RepoAnalysisExecutor,
  RepoAnalysisJobData
} from './types.js';

export const defaultRepoAnalysisExecutor: RepoAnalysisExecutor = async ({
  owner,
  name,
  cloneUrl,
  htmlUrl,
  runValidators
}): Promise<RepoAnalysisExecutionResult> => {
  let cleanup: (() => void) | null = null;
  try {
    const cloned = cloneGithubRepoShallow({
      owner,
      repo: name,
      cloneUrl,
      htmlUrl
    });
    cleanup = cloned.cleanup;
    const { report, evidence } = analyzeRepositoryToEvidence(
      cloned.tmpDir,
      `${owner}/${name}`,
      { runValidators }
    );
    return {
      findings: report.findings,
      evidence,
      languages: report.languages,
      fileCount: report.fileCount
    };
  } finally {
    if (cleanup) cleanup();
  }
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface CreateRepoWorkerOptions {
  redisUrl: string;
  repoStore: RepositoryStore;
  queueName?: string;
  concurrency?: number;
  timeoutMs?: number;
  executor?: RepoAnalysisExecutor;
}

export function createRepoAnalysisWorker(options: CreateRepoWorkerOptions): Worker<RepoAnalysisJobData> {
  const queueName = options.queueName || DEFAULT_REPO_QUEUE_NAME;
  const concurrency = options.concurrency ?? 2;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const executor = options.executor || defaultRepoAnalysisExecutor;
  const repoStore = options.repoStore;
  const connection = createRedisClient(options.redisUrl);

  const worker = new Worker<RepoAnalysisJobData>(
    queueName,
    async (job: Job<RepoAnalysisJobData>) => {
      const { repositoryId, ownerUserId, runValidators } = job.data;
      const jobId = String(job.id || `repo-analysis-${repositoryId}`);
      const startedAtIso = new Date().toISOString();

      // Atomic status transition + strict candidate ownership check in PostgreSQL.
      const record = await repoStore.markProcessingIfOwned(
        repositoryId,
        ownerUserId,
        jobId,
        startedAtIso
      );
      if (!record) {
        throw new UnrecoverableError('REPOSITORY_NOT_FOUND_OR_FORBIDDEN');
      }

      try {
        const result = await withTimeout(
          executor({
            owner: record.owner,
            name: record.name,
            cloneUrl: record.cloneUrl,
            htmlUrl: record.url,
            runValidators
          }),
          timeoutMs,
          `Repository analysis (${repositoryId})`
        );

        // Persist findings/evidence in PostgreSQL BEFORE marking job completed in BullMQ.
        await repoStore.update({
          ...record,
          status: 'completed',
          errorMessage: null,
          findings: result.findings,
          evidence: result.evidence,
          languages: result.languages,
          fileCount: result.fileCount,
          lastJobId: jobId,
          analysisStartedAt: null,
          lastAnalyzedAt: new Date().toISOString()
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Repository analysis failed.';
        const maxAttempts = job.opts.attempts ?? 1;
        const isFinalAttempt =
          err instanceof UnrecoverableError || job.attemptsMade + 1 >= maxAttempts;

        await repoStore
          .update({
            ...record,
            status: isFinalAttempt ? 'failed' : 'queued',
            errorMessage: message.slice(0, 500),
            lastJobId: jobId,
            analysisStartedAt: null
          })
          .catch(() => undefined);

        console.error(
          JSON.stringify({
            level: 'error',
            component: 'repo_analysis_worker',
            event: isFinalAttempt ? 'job_failed_permanent' : 'job_failed_retrying',
            jobId,
            repositoryId,
            attempt: job.attemptsMade + 1,
            maxAttempts,
            message: message.slice(0, 300),
            timestamp: new Date().toISOString()
          })
        );

        throw err;
      }
    },
    {
      connection,
      concurrency,
      lockDuration: 30_000,
      stalledInterval: 10_000
    }
  );

  worker.on('stalled', (jobId) => {
    console.warn(
      JSON.stringify({
        level: 'warn',
        component: 'repo_analysis_worker',
        event: 'job_stalled',
        jobId,
        timestamp: new Date().toISOString()
      })
    );
  });

  worker.on('failed', (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    const isUnrecoverable = err.name === 'UnrecoverableError';
    const isFinal = isUnrecoverable || job.attemptsMade >= maxAttempts;
    const failureCategory = isUnrecoverable
      ? 'unrecoverable'
      : isFinal
        ? 'retry_exhausted'
        : 'transient_retry';

    console.error(
      JSON.stringify({
        level: 'error',
        component: 'repo_analysis_worker',
        event: isFinal ? 'job_terminal_failure' : 'job_retry_scheduled',
        jobId: String(job.id || ''),
        repositoryId: job.data.repositoryId,
        attemptsMade: job.attemptsMade,
        maxAttempts,
        failureCategory,
        message: (err.message || 'Unknown error').slice(0, 300),
        timestamp: new Date().toISOString()
      })
    );

    if (isFinal && !isUnrecoverable) {
      // Idempotently ensure terminal failures (e.g., maxStalledCount exceeded) are persisted
      // without ever overwriting a completed repository result.
      void repoStore
        .findById(job.data.repositoryId)
        .then((current) => {
          if (!current || current.status === 'completed' || current.status === 'failed') {
            return;
          }
          if (current.ownerUserId !== job.data.ownerUserId) {
            return;
          }
          return repoStore.update({
            ...current,
            status: 'failed',
            errorMessage: (err.message || 'Repository analysis failed after retries.').slice(0, 500),
            analysisStartedAt: null
          });
        })
        .catch(() => undefined);
    }
  });

  const origClose = worker.close.bind(worker);
  worker.close = async (force?: boolean) => {
    await origClose(force);
    await connection.quit().catch(() => connection.disconnect());
  };

  worker.on('error', (err) => {
    console.error(
      JSON.stringify({
        level: 'error',
        component: 'repo_analysis_worker',
        event: 'redis_error',
        message: err.message,
        timestamp: new Date().toISOString()
      })
    );
  });

  return worker;
}

/**
 * Recovers repositories left in `processing` past the stale threshold (e.g., after hard crash/OOM).
 */
export async function recoverStaleProcessingJobs(
  repoStore: RepositoryStore,
  staleThresholdMs: number
): Promise<number> {
  const cutoffIso = new Date(Date.now() - staleThresholdMs).toISOString();
  const stale = await repoStore.findStaleProcessing(cutoffIso);
  for (const record of stale) {
    await repoStore.update({
      ...record,
      status: 'failed',
      errorMessage: 'Analysis interrupted (stale processing job recovered). Please re-run.',
      analysisStartedAt: null
    });
  }
  return stale.length;
}
