import { createRepoContext } from './common/walker.js';
import { analyzeDocker } from './detectors/docker.js';
import { analyzeTerraform } from './detectors/terraform.js';
import { analyzeKubernetes } from './detectors/kubernetes.js';
import { analyzeCicd } from './detectors/cicd.js';
import { analyzeSecurity } from './detectors/security.js';
import { analyzeTesting } from './detectors/testing.js';
import { analyzeObservability } from './detectors/observability.js';
import { findingsToEvidence } from './evidence/adapter.js';
import type { TechnicalFinding } from './detectors/types.js';

export {
  parseGithubRepoUrl,
  cloneGithubRepoShallow,
  fetchGithubRepoMetadata,
  type ParsedGithubRepo,
  type GithubRepoMetadata
} from './repository/github.js';
export { findingsToEvidence } from './evidence/adapter.js';
export type { TechnicalFinding, FindingSeverity, EvidenceLevel } from './detectors/types.js';

export interface AnalysisReport {
  rootDir: string;
  fileCount: number;
  languages: string[];
  findings: TechnicalFinding[];
  limitations: string;
}

const EXTENSION_LANGUAGES: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.java': 'Java',
  '.tf': 'Terraform',
  '.yml': 'YAML',
  '.yaml': 'YAML'
};

export interface AnalyzeOptions {
  runValidators?: boolean;
}

/**
 * Analyzes a local repository directory without executing untrusted repository code.
 */
export function analyzeLocalRepository(
  rootDir: string,
  options: AnalyzeOptions = {}
): AnalysisReport {
  const { runValidators = false } = options;
  const ctx = createRepoContext(rootDir);

  const langSet = new Set<string>();
  for (const file of ctx.files) {
    const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
    if (EXTENSION_LANGUAGES[ext]) langSet.add(EXTENSION_LANGUAGES[ext]);
  }

  const findings: TechnicalFinding[] = [
    ...analyzeDocker(ctx, runValidators),
    ...analyzeTerraform(ctx, runValidators),
    ...analyzeKubernetes(ctx),
    ...analyzeCicd(ctx, runValidators),
    ...analyzeSecurity(ctx, runValidators),
    ...analyzeTesting(ctx),
    ...analyzeObservability(ctx)
  ];

  return {
    rootDir: ctx.rootDir,
    fileCount: ctx.files.length,
    languages: [...langSet].sort(),
    findings,
    limitations:
      'Static analysis does not execute untrusted repository code, run terraform apply, or prove runtime security/correctness. ' +
      'Unavailable external validators are reported as not_run.'
  };
}

export function analyzeRepositoryToEvidence(
  rootDir: string,
  repositoryLabel: string,
  options: AnalyzeOptions = {}
) {
  const report = analyzeLocalRepository(rootDir, options);
  const evidence = findingsToEvidence(repositoryLabel, report.findings);
  return { report, evidence };
}
