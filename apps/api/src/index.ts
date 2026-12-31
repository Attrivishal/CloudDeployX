import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadEnv } from './config/env.js';
import { apiRateLimiter, errorHandler } from './middleware/security.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';

export function createApp() {
  const env = loadEnv();
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRateLimiter);

  app.use('/api/v1', createHealthRouter());
  app.use('/api/v1/auth', createAuthRouter(env.SESSION_SECRET));

  app.get('/metrics', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(
      [
        '# HELP roleready_process_uptime_seconds API process uptime in seconds',
        '# TYPE roleready_process_uptime_seconds gauge',
        `roleready_process_uptime_seconds ${process.uptime().toFixed(2)}`
      ].join('\n') + '\n'
    );
  });

  app.use(errorHandler);
  return { app, env };
}

const isMain = process.argv[1] && process.argv[1].endsWith('index.js');
if (isMain || process.argv[1]?.endsWith('index.ts')) {
  const { app, env } = createApp();
  app.listen(env.PORT, () => {
    console.log(
      JSON.stringify({
        level: 'info',
        service: '@roleready/api',
        port: env.PORT,
        databaseMode: env.DATABASE_URL ? 'postgresql' : 'in_memory_dev_mode',
        timestamp: new Date().toISOString()
      })
    );
  });
}
