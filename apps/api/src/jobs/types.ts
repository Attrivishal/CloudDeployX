import type { EvidenceItem } from '@roleready/assessment-engine';
import type { TechnicalFinding } from '@roleready/technical-analyzer';

export interface RepoAnalysisJobData {
  repositoryId: string;
  ownerUserId: string;
  runValidators: boolean;
}

export interface EnqueueResult {
  jobId: string;
  duplicate: boolean;
}

export interface RepoAnalysisExecutionResult {
  findings: TechnicalFinding[];
  evidence: EvidenceItem[];
  languages: string[];
  fileCount: number;
}

export type RepoAnalysisExecutor = (params: {
  owner: string;
  name: string;
  cloneUrl: string;
  htmlUrl: string;
  runValidators: boolean;
}) => Promise<RepoAnalysisExecutionResult>;

export interface RepoAnalysisQueue {
  mode: 'bullmq_redis' | 'in_memory_dev_mode';
  enqueue(data: RepoAnalysisJobData): Promise<EnqueueResult>;
  getJobState(jobId: string): Promise<string | null>;
  ping?: () => Promise<boolean>;
  close(): Promise<void>;
}
