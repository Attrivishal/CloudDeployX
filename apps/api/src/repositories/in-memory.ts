import type {
  AppRepositories,
  AssessmentRepository,
  JobDescriptionRepository,
  RepositoryStore,
  ResumeRepository,
  StoredAssessmentRecord,
  StoredJobDescriptionRecord,
  StoredRepositoryRecord,
  StoredResumeRecord,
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
  const resumeMap = new Map<string, StoredResumeRecord>();
  const jdMap = new Map<string, StoredJobDescriptionRecord>();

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
      repoMap.set(record.id, {
        ...record,
        lastJobId: record.lastJobId ?? null,
        analysisStartedAt: record.analysisStartedAt ?? null
      });
      return repoMap.get(record.id)!;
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
    },
    async markProcessingIfOwned(id, ownerUserId, jobId, startedAtIso) {
      const existing = repoMap.get(id);
      if (!existing || existing.ownerUserId !== ownerUserId) return null;
      const updated: StoredRepositoryRecord = {
        ...existing,
        status: 'processing',
        lastJobId: jobId,
        errorMessage: null,
        analysisStartedAt: startedAtIso
      };
      repoMap.set(id, updated);
      return updated;
    },
    async findStaleProcessing(olderThanIso) {
      const cutoff = new Date(olderThanIso).getTime();
      return [...repoMap.values()].filter(
        (r) =>
          r.status === 'processing' &&
          r.analysisStartedAt !== null &&
          r.analysisStartedAt !== undefined &&
          new Date(r.analysisStartedAt).getTime() < cutoff
      );
    }
  };

  const resumes: ResumeRepository = {
    async create(record) {
      resumeMap.set(record.id, record);
      return record;
    },
    async findById(id) {
      return resumeMap.get(id) || null;
    },
    async listByUser(userId) {
      return [...resumeMap.values()]
        .filter((r) => r.ownerUserId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  };

  const jobDescriptions: JobDescriptionRepository = {
    async create(record) {
      jdMap.set(record.id, record);
      return record;
    },
    async findById(id) {
      return jdMap.get(id) || null;
    },
    async listByUser(userId) {
      return [...jdMap.values()]
        .filter((r) => r.ownerUserId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  };

  return {
    mode: 'in_memory_dev_mode',
    users,
    assessments,
    repositories,
    resumes,
    jobDescriptions
  };
}
