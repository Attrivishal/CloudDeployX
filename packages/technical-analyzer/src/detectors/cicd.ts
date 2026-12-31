import path from 'node:path';
import YAML from 'yaml';
import type { RepoContext } from '../common/walker.js';
import { runActionlint } from '../validators/runner.js';
import type { TechnicalFinding } from './types.js';

export function analyzeCicd(ctx: RepoContext, runValidators: boolean): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];
  const workflows = ctx.files.filter((f) => /^\.github\/workflows\/.+\.(yml|yaml)$/i.test(f));

  for (const wf of workflows) {
    const content = ctx.read(wf) || '';
    let hasPermissions = false;
    let hasUnpinned = false;
    let hasInjection = false;
    let hasTests = /\b(npm test|pytest|go test|vitest|jest|cargo test)\b/i.test(content);

    try {
      const parsed = YAML.parse(content) as Record<string, unknown> | null;
      if (parsed && typeof parsed === 'object') {
        if (parsed.permissions) hasPermissions = true;
        const jobs = (parsed.jobs && typeof parsed.jobs === 'object' ? Object.values(parsed.jobs) : []) as Array<Record<string, unknown>>;
        for (const job of jobs) {
          if (job?.permissions) hasPermissions = true;
          const steps = Array.isArray(job?.steps) ? job.steps : [];
          for (const step of steps as Array<Record<string, unknown>>) {
            if (typeof step?.uses === 'string') {
              const ref = step.uses.split('@')[1];
              if (!ref || /^(main|master|head)$/i.test(ref)) hasUnpinned = true;
            }
            if (
              typeof step?.run === 'string' &&
              /\$\{\{\s*github\.event\.(issue|pull_request|comment|head_commit)\./i.test(step.run)
            ) {
              hasInjection = true;
            }
          }
        }
      }
    } catch {
      findings.push({
        skillId: 'ci-cd-pipelines',
        category: 'cicd',
        severity: 'high',
        filePath: wf,
        evidenceLevel: 'failed',
        detectionMethod: 'yaml_parse',
        validatorName: 'yaml',
        validatorVersion: null,
        validationResult: 'failed',
        explanation: 'GitHub Actions workflow failed YAML syntax parsing.',
        remediation: 'Fix YAML indentation and syntax errors in the workflow file.',
        excerpt: wf,
        timestamp: now
      });
      continue;
    }

    const issues = [
      !hasPermissions ? 'missing permissions:' : null,
      hasUnpinned ? 'unpinned action ref (@main/@master)' : null,
      hasInjection ? 'potential script injection in run:' : null,
      !hasTests ? 'no test step detected' : null
    ].filter(Boolean);

    findings.push({
      skillId: 'ci-cd-pipelines',
      category: 'cicd',
      severity: hasInjection ? 'high' : issues.length > 0 ? 'medium' : 'info',
      filePath: wf,
      evidenceLevel: 'structurally_inspected',
      detectionMethod: 'github_actions_static_ast',
      validatorName: null,
      validatorVersion: null,
      validationResult: 'not_applicable',
      explanation: issues.length > 0
        ? `Workflow inspected with issues: ${issues.join(', ')}.`
        : 'Workflow inspected: permissions, pinned refs, and test steps present.',
      remediation: issues.length > 0
        ? `Address: ${issues.join('; ')}.`
        : 'Keep actions pinned and consider full commit SHA pinning.',
      excerpt: wf,
      timestamp: now
    });

    if (runValidators) {
      const lint = runActionlint(path.basename(wf), path.dirname(path.join(ctx.rootDir, wf)));
      findings.push({
        skillId: 'ci-cd-pipelines',
        category: 'cicd',
        severity: lint.status === 'failed' ? 'medium' : 'info',
        filePath: wf,
        evidenceLevel: lint.status === 'passed' ? 'validated' : lint.status === 'failed' ? 'failed' : 'detected',
        detectionMethod: 'external_validator',
        validatorName: lint.tool,
        validatorVersion: lint.version,
        validationResult: lint.status,
        explanation: lint.summary,
        remediation: lint.status === 'failed' ? 'Fix actionlint findings.' : 'No action required.',
        excerpt: lint.rawOutput.slice(0, 240),
        timestamp: now
      });
    }
  }

  return findings;
}
