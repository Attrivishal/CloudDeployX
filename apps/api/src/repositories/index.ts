import { createInMemoryRepositories } from './in-memory.js';
import { createPrismaRepositories } from './prisma.js';
import type { AppRepositories } from './types.js';

export type {
  AppRepositories,
  UserRepository,
  AssessmentRepository,
  RepositoryStore,
  ResumeRepository,
  JobDescriptionRepository,
  StoredUserRecord,
  StoredAssessmentRecord,
  StoredRepositoryRecord,
  StoredResumeRecord,
  StoredJobDescriptionRecord
} from './types.js';
export { createInMemoryRepositories } from './in-memory.js';
export { createPrismaRepositories } from './prisma.js';

/**
 * Selects the repository implementation based on NODE_ENV and DATABASE_URL.
 * Production mode fails closed if DATABASE_URL is absent.
 */
export function createRepositories(nodeEnv: string, databaseUrl?: string): AppRepositories {
  if (nodeEnv === 'production' && !databaseUrl) {
    throw new Error('DATABASE_URL is required in production mode. In-memory fallback is development-only.');
  }

  if (databaseUrl) {
    return createPrismaRepositories(databaseUrl);
  }

  return createInMemoryRepositories();
}
