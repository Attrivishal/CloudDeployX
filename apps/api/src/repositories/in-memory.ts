import type {
  AppRepositories,
  AssessmentRepository,
  RepositoryStore,
  StoredAssessmentRecord,
  StoredRepositoryRecord,
  StoredUserRecord,
  UserRepository
} from './types.js';

/**
 * Strictly development/test in-memory repository implementations.
 * Why: Allows fast local dev and deterministic unit tests without requiring a running PostgreSQL instance.
 */
export function createInMemoryRepositories(): AppRepositories {
  const userMap = new Map<string, StoredUserRecord>();
  const assessmentMap = new Map<string, StoredAssessmentRecord>();
  const repoMap = new Map<string, StoredRepositoryRecord>();

  const users: UserRepository = {
    async findByEmail(email) {
      return userMap.get(email.toLowerCase()) || null;
    },
    async create(user) {
      const key = user.email.toLowerCase();
      if (userMap.has(key)) {
        throw new Error('EMAIL_EXISTS');
      }
      userMap.set(key, user);
      return user;
    }
  };

  const assessments: AssessmentRepository = {
    async create(record) {
      assessmentMap.set(record.id, record);
      return record;
    },
    async findById(id) {
      return assessmentMap.get(id) || null;
    },
    async listByUser(userId) {
      return [...assessmentMap.values()]
        .filter((r) => r.ownerUserId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  };

  const repositories: RepositoryStore = {
    async create(record) {
      repoMap.set(record.id, record);
      return record;
    },
    async findById(id) {
      return repoMap.get(id) || null;
    },
    async listByUser(userId) {
      return [...repoMap.values()]
        .filter((r) => r.ownerUserId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async update(record) {
      repoMap.set(record.id, record);
      return record;
    }
  };

  return {
    mode: 'in_memory_dev_mode',
    users,
    assessments,
    repositories
  };
}
