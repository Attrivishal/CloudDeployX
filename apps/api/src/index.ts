import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { loadRoleCatalogue, loadSkillTaxonomy } from '@roleready/role-engine';
import { loadEnv } from './config/env.js';
import { apiRateLimiter, errorHandler } from './middleware/security.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createRolesRouter } from './routes/roles.js';
import { createJobDescriptionsRouter } from './routes/job-descriptions.js';
import { createResumesRouter } from './routes/resumes.js';
import { createAssessmentsRouter } from './routes/assessments.js';
import { createRepositoriesRouter } from './routes/repositories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../../data');
const DEFAULT_STORAGE_DIR = path.resolve(__dirname, '../../../data/uploads');

export interface CreateAppOptions {
  dataDir?: string;
  storageDir?: string;
}

export function createApp(options: CreateAppOptions = {}) {
  const env = loadEnv();

  // Fail closed in production if PostgreSQL is not configured.
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production mode. In-memory fallback is development-only.');
  }

  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const storageDir = options.storageDir || process.env.LOCAL_STORAGE_DIR || DEFAULT_STORAGE_DIR;

  const taxonomy = loadSkillTaxonomy(dataDir);
  const roles = loadRoleCatalogue(dataDir);

  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRateLimiter);

  app.use('/api/v1', createHealthRouter());
  app.use('/api/v1/auth', createAuthRouter(env.SESSION_SECRET));
  app.use('/api/v1/roles', createRolesRouter(roles));
  app.use('/api/v1/job-descriptions', createJobDescriptionsRouter(taxonomy, roles));
  app.use('/api/v1/resumes', createResumesRouter(taxonomy, storageDir));
  app.use('/api/v1/assessments', createAssessmentsRouter(roles, taxonomy, env.SESSION_SECRET));
  app.use('/api/v1/repositories', createRepositoriesRouter(env.SESSION_SECRET));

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
  return { app, env, roles, taxonomy };
}

const isMain = process.argv[1] && (process.argv[1].endsWith('index.js') || process.argv[1].endsWith('index.ts'));
if (isMain) {
  const { app, env, roles } = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(
      JSON.stringify({
        level: 'info',
        service: '@roleready/api',
        port: env.PORT,
        rolesLoaded: roles.length,
        databaseMode: env.DATABASE_URL ? 'postgresql' : 'in_memory_dev_mode',
        timestamp: new Date().toISOString()
      })
    );
  });

  const shutdown = (signal: string) => {
    console.log(JSON.stringify({ level: 'info', event: 'shutdown_started', signal, timestamp: new Date().toISOString() }));
    server.close(() => {
      console.log(JSON.stringify({ level: 'info', event: 'shutdown_complete', timestamp: new Date().toISOString() }));
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
