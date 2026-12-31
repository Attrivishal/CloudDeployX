import type { AssessmentOutput, EvidenceItem } from '@roleready/assessment-engine';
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
  jobDescriptionId?: string | null;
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
  lastJobId?: string | null;
  analysisStartedAt?: string | null;
  createdAt: string;
  lastAnalyzedAt: string | null;
}

export interface StoredResumeRecord {
  id: string;
  ownerUserId: string;
  originalName: string;
  fileType: 'pdf' | 'docx';
  sizeBytes: number;
  sha256: string;
  storageKey: string;
  extractedText: string;
  createdAt: string;
}

export interface StoredJobDescriptionRecord {
  id: string;
  ownerUserId: string;
  title: string | null;
  rawText: string;
  detectedSeniority: string | null;
  requiredSkills: unknown[];
  preferredSkills: unknown[];
  roleComparison: unknown | null;
  createdAt: string;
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
  markProcessingIfOwned(
    id: string,
    ownerUserId: string,
    jobId: string,
    startedAtIso: string
  ): Promise<StoredRepositoryRecord | null>;
  findStaleProcessing(olderThanIso: string): Promise<StoredRepositoryRecord[]>;
}

export interface ResumeRepository {
  create(record: StoredResumeRecord): Promise<StoredResumeRecord>;
  findById(id: string): Promise<StoredResumeRecord | null>;
  listByUser(userId: string): Promise<StoredResumeRecord[]>;
}

export interface JobDescriptionRepository {
  create(record: StoredJobDescriptionRecord): Promise<StoredJobDescriptionRecord>;
  findById(id: string): Promise<StoredJobDescriptionRecord | null>;
  listByUser(userId: string): Promise<StoredJobDescriptionRecord[]>;
}

export interface AppRepositories {
  mode: 'postgresql' | 'in_memory_dev_mode';
  users: UserRepository;
  assessments: AssessmentRepository;
  repositories: RepositoryStore;
  resumes: ResumeRepository;
  jobDescriptions: JobDescriptionRepository;
  ping?: () => Promise<boolean>;
  disconnect?: () => Promise<void>;
}
