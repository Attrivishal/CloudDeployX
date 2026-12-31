import { defineConfig, devices } from '@playwright/test';

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://roleready:roleready_dev_change_me@localhost:5432/roleready?schema=public';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-results/playwright-report' }]],
  outputDir: 'test-results/playwright-artifacts',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: [
    {
      command: 'node apps/api/dist/index.js',
      url: 'http://127.0.0.1:4000/api/v1/health',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        NODE_ENV: 'development',
        PORT: '4000',
        WEB_ORIGIN: 'http://127.0.0.1:5173',
        DATABASE_URL,
        REDIS_URL,
        SESSION_SECRET: 'playwright-e2e-session-secret-32chars-min'
      }
    },
    {
      command: 'npm run dev --workspace=@roleready/web -- --host 127.0.0.1 --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: false,
      timeout: 30_000
    }
  ]
});
