import path from 'node:path';
import type { RepoContext } from '../common/walker.js';
import { runHadolint } from '../validators/runner.js';
import type { TechnicalFinding } from './types.js';

export function analyzeDocker(ctx: RepoContext, runValidators: boolean): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];
  const dockerfiles = ctx.files.filter((f) => /(^|\/)Dockerfile(\.[^/]+)?$/i.test(f));
  const hasDockerignore = ctx.files.some((f) => /(^|\/)\.dockerignore$/i.test(f));

  if (dockerfiles.length === 0) return findings;

  for (const df of dockerfiles) {
    const content = ctx.read(df) || '';
    const fromLines = content.match(/^\s*FROM\s+([^\s]+)/gim) || [];
    const usesLatest = fromLines.some((l) => /:latest$/i.test(l.trim()) || !l.includes(':'));
    const hasNonRootUser = /^\s*USER\s+(?!root\b)\S+/im.test(content);
    const hasHealthcheck = /^\s*HEALTHCHECK\s+/im.test(content);
    const isMultiStage = fromLines.length > 1 || /\s+AS\s+\w+/i.test(content);

    findings.push({
      skillId: 'docker-containers',
      category: 'docker',
      severity: usesLatest || !hasNonRootUser ? 'medium' : 'info',
      filePath: df,
      evidenceLevel: 'structurally_inspected',
      detectionMethod: 'dockerfile_static_ast',
      validatorName: null,
      validatorVersion: null,
      validationResult: 'not_applicable',
      explanation: `Dockerfile inspected: multi-stage=${isMultiStage}, non-root=${hasNonRootUser}, healthcheck=${hasHealthcheck}, dockerignore=${hasDockerignore}, unpinnedBase=${usesLatest}.`,
      remediation: usesLatest || !hasNonRootUser
        ? 'Pin base image to an explicit version tag (e.g., node:20-alpine) and add a non-root USER instruction.'
        : 'Maintain container image updates and scan images with Trivy.',
      excerpt: fromLines[0]?.trim() || 'Dockerfile',
      timestamp: now
    });

    if (runValidators) {
      const hadolint = runHadolint(path.basename(df), path.dirname(path.join(ctx.rootDir, df)));
      findings.push({
        skillId: 'docker-containers',
        category: 'docker',
        severity: hadolint.status === 'failed' ? 'medium' : 'info',
        filePath: df,
        evidenceLevel: hadolint.status === 'passed' ? 'validated' : hadolint.status === 'failed' ? 'failed' : 'detected',
        detectionMethod: 'external_validator',
        validatorName: hadolint.tool,
        validatorVersion: hadolint.version,
        validationResult: hadolint.status,
        explanation: hadolint.summary,
        remediation: hadolint.status === 'failed' ? 'Resolve Hadolint warnings in Dockerfile.' : 'No action required.',
        excerpt: hadolint.rawOutput.slice(0, 240),
        timestamp: now
      });
    }
  }

  return findings;
}
