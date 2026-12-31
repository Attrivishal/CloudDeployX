import type { AssessmentOutput } from '@roleready/assessment-engine';
import type { EvidenceItem } from '@roleready/assessment-engine';
import type { TechnicalFinding } from '@roleready/technical-analyzer';

export interface StoredUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: string;
  passwordHash: string;
  createdAt: string;
}

export interface StoredAssessmentRecord {
  id: string;
  ownerUserId: string;
  createdAt: string;
  result: AssessmentOutput;
}

export type RepoJobStatus = 'idle' | 'queued' | 'processing' | 'completed' | 'failed';

export interface StoredRepositoryRecord {
  id: string;
  ownerUserId: string;
  owner: string;
  name: string;
  url: string;
  cloneUrl: string;
  status: RepoJobStatus;
  errorMessage: string | null;
  findings: TechnicalFinding[];
  evidence: EvidenceItem[];
  languages: string[];
  fileCount: number;
  createdAt: string;
  lastAnalyzedAt: string | null;
}

export interface UserRepository {
  findByEmail(email: string): Promise<StoredUserRecord | null>;
  create(user: StoredUserRecord): Promise<StoredUserRecord>;
}

export interface AssessmentRepository {
  create(record: StoredAssessmentRecord): Promise<StoredAssessmentRecord>;
  findById(id: string): Promise<StoredAssessmentRecord | null>;
  listByUser(userId: string): Promise<StoredAssessmentRecord[]>;
}

export interface RepositoryStore {
  create(record: StoredRepositoryRecord): Promise<StoredRepositoryRecord>;
  findById(id: string): Promise<StoredRepositoryRecord | null>;
  listByUser(userId: string): Promise<StoredRepositoryRecord[]>;
  update(record: StoredRepositoryRecord): Promise<StoredRepositoryRecord>;
}

export interface AppRepositories {
  mode: 'postgresql' | 'in_memory_dev_mode';
  users: UserRepository;
  assessments: AssessmentRepository;
  repositories: RepositoryStore;
}
