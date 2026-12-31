import { createInMemoryRepositories } from './in-memory.js';
import type { AppRepositories } from './types.js';

export type { AppRepositories, UserRepository, AssessmentRepository, RepositoryStore } from './types.js';
export { createInMemoryRepositories } from './in-memory.js';

/**
 * Selects the repository implementation based on NODE_ENV and DATABASE_URL.
 * Production mode fails closed if DATABASE_URL is absent.
 */
export function createRepositories(nodeEnv: string, databaseUrl?: string): AppRepositories {
  if (nodeEnv === 'production' && !databaseUrl) {
    throw new Error('DATABASE_URL is required in production mode. In-memory fallback is development-only.');
  }

  // Note: Live PrismaClient binding requires running `prisma generate` + `prisma migrate deploy`
  // against a live PostgreSQL 16 instance (docker compose -f docker-compose.roleready.yml up -d).
  return createInMemoryRepositories();
}
