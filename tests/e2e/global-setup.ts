const { spawn } = require('node:child_process');
const path = require('node:path');

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://roleready:roleready_dev_change_me@localhost:5432/roleready?schema=public';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

/**
 * Starts the standalone BullMQ worker process for the duration of the E2E suite
 * and stops it gracefully via SIGTERM during teardown.
 */
module.exports = async function globalSetup() {
  const workerEntry = path.resolve(process.cwd(), 'apps/api/dist/worker.js');
  const child = spawn(process.execPath, [workerEntry], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL,
      REDIS_URL,
      REPO_SCAN_CONCURRENCY: '2',
      REPO_SCAN_TIMEOUT_MS: '45000'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(undefined), 2000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('@roleready/worker')) {
        clearTimeout(timer);
        resolve(undefined);
      }
    });
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code) => {
      if (code !== null && code !== 0) {
        clearTimeout(timer);
        reject(new Error(`RoleReady worker exited early with code ${code}`));
      }
    });
  });

  return async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolve(undefined);
        }, 5000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve(undefined);
        });
      });
    }
  };
};
