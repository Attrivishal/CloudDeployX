import type { RepoContext } from '../common/walker.js';
import type { TechnicalFinding } from './types.js';

export function analyzeObservability(ctx: RepoContext): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];

  for (const file of ctx.files) {
    if (!/\.(js|ts|py|go|yml|yaml|json)$/i.test(file) || file.startsWith('test/') || file.includes('technical-analyzer/')) {
      continue;
    }
    const content = ctx.read(file);
    if (!content) continue;

    if (/['"`]\/(health|healthz|ready|readyz)['"`]/i.test(content)) {
      findings.push({
        skillId: 'observability-monitoring',
        category: 'observability',
        severity: 'info',
        filePath: file,
        evidenceLevel: 'structurally_inspected',
        detectionMethod: 'endpoint_pattern_inspection',
        validatorName: null,
        validatorVersion: null,
        validationResult: 'not_applicable',
        explanation: 'Health/readiness probe endpoint detected in source code.',
        remediation: 'Verify the endpoint checks real downstream dependencies (DB/cache) where applicable.',
        excerpt: '/health endpoint',
        timestamp: now
      });
      break;
    }
  }

  for (const file of ctx.files) {
    if (file.includes('technical-analyzer/')) continue;
    if (/prometheus|grafana|alerts?\.ya?ml/i.test(file)) {
      findings.push({
        skillId: 'observability-monitoring',
        category: 'observability',
        severity: 'info',
        filePath: file,
        evidenceLevel: 'detected',
        detectionMethod: 'monitoring_config_detection',
        validatorName: null,
        validatorVersion: null,
        validationResult: 'not_applicable',
        explanation: `Monitoring/alerting configuration detected (${file}).`,
        remediation: 'Validate alert rules with promtool and document escalation runbooks.',
        excerpt: file,
        timestamp: now
      });
      break;
    }
  }

  return findings;
}
