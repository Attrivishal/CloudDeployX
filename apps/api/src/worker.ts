import { loadEnv } from './config/env.js';
import { createRepositories } from './repositories/index.js';
import {
  createRepoAnalysisWorker,
  recoverStaleProcessingJobs
} from './jobs/repo-analysis-worker.js';

const env = loadEnv();

if (!env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required to run the RoleReady worker.');
}
if (!env.REDIS_URL) {
  throw new Error('REDIS_URL is required to run the RoleReady worker.');
}

const repos = createRepositories(env.NODE_ENV, env.DATABASE_URL);
const worker = createRepoAnalysisWorker({
  redisUrl: env.REDIS_URL,
  repoStore: repos.repositories,
  concurrency: env.REPO_SCAN_CONCURRENCY,
  timeoutMs: env.REPO_SCAN_TIMEOUT_MS
});

// Run stale-job recovery on boot and periodically thereafter.
recoverStaleProcessingJobs(repos.repositories, env.REPO_STALE_JOB_MS).catch(() => undefined);
const recoveryTimer = setInterval(() => {
  recoverStaleProcessingJobs(repos.repositories, env.REPO_STALE_JOB_MS).catch(() => undefined);
}, Math.min(env.REPO_STALE_JOB_MS, 60_000));

console.log(
  JSON.stringify({
    level: 'info',
    service: '@roleready/worker',
    concurrency: env.REPO_SCAN_CONCURRENCY,
    timeoutMs: env.REPO_SCAN_TIMEOUT_MS,
    timestamp: new Date().toISOString()
  })
);

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(
    JSON.stringify({
      level: 'info',
      service: '@roleready/worker',
      event: 'shutdown_started',
      signal,
      timestamp: new Date().toISOString()
    })
  );
  clearInterval(recoveryTimer);
  await worker.close();
  if (repos.disconnect) {
    await repos.disconnect().catch(() => undefined);
  }
  console.log(
    JSON.stringify({
      level: 'info',
      service: '@roleready/worker',
      event: 'shutdown_complete',
      timestamp: new Date().toISOString()
    })
  );
  process.exit(0);
};

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
