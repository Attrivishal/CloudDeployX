import type { RepoContext } from '../common/walker.js';
import { runGitleaks, runTrivyConfig } from '../validators/runner.js';
import type { TechnicalFinding } from './types.js';

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'AWS Access Key ID', regex: /AKIA[0-9A-Z]{16}/ },
  { label: 'GitHub Personal Access Token', regex: /ghp_[A-Za-z0-9]{36}/ },
  { label: 'GitHub Fine-Grained Token', regex: /github_pat_[A-Za-z0-9_]{22,}/ },
  { label: 'Private Key Header', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ }
];

export function analyzeSecurity(ctx: RepoContext, runValidators: boolean): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];

  for (const file of ctx.files) {
    if (/(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/i.test(file) || /\.(pem|key|p12)$/i.test(file)) {
      findings.push({
        skillId: 'security-devsecops',
        category: 'security',
        severity: 'critical',
        filePath: file,
        evidenceLevel: 'structurally_inspected',
        detectionMethod: 'sensitive_filename_check',
        validatorName: null,
        validatorVersion: null,
        validationResult: 'failed',
        explanation: `Sensitive file committed to repository: ${file}.`,
        remediation: 'Remove file from repository, add pattern to .gitignore, and rotate any exposed credentials.',
        excerpt: '[sensitive file — contents redacted]',
        timestamp: now
      });
      continue;
    }

    // Never scan the analyzer's own pattern definitions
    if (file.includes('technical-analyzer/src/detectors/security') || file.includes('src/scanner/detectors/hygiene')) {
      continue;
    }

    const content = ctx.read(file);
    if (!content) continue;
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(content)) {
        findings.push({
          skillId: 'security-devsecops',
          category: 'security',
          severity: 'critical',
          filePath: file,
          evidenceLevel: 'structurally_inspected',
          detectionMethod: 'redacted_secret_pattern_scan',
          validatorName: null,
          validatorVersion: null,
          validationResult: 'failed',
          explanation: `Potential ${pat.label} detected in ${file} (value redacted for safety).`,
          remediation: 'Remove the hardcoded secret immediately, rotate it, and load via environment variables or a secrets manager.',
          excerpt: `[REDACTED ${pat.label}]`,
          timestamp: now
        });
      }
    }
  }

  if (runValidators) {
    const trivy = runTrivyConfig(ctx.rootDir);
    findings.push({
      skillId: 'security-devsecops',
      category: 'security',
      severity: trivy.status === 'failed' ? 'high' : 'info',
      filePath: '.',
      evidenceLevel: trivy.status === 'passed' ? 'validated' : trivy.status === 'failed' ? 'failed' : 'detected',
      detectionMethod: 'external_validator',
      validatorName: trivy.tool,
      validatorVersion: trivy.version,
      validationResult: trivy.status,
      explanation: trivy.summary,
      remediation: trivy.status === 'failed' ? 'Remediate HIGH/CRITICAL Trivy misconfiguration findings.' : 'Continue scanning regularly.',
      excerpt: trivy.rawOutput.slice(0, 240),
      timestamp: now
    });

    const gitleaks = runGitleaks(ctx.rootDir);
    findings.push({
      skillId: 'security-devsecops',
      category: 'security',
      severity: gitleaks.status === 'failed' ? 'critical' : 'info',
      filePath: '.',
      evidenceLevel: gitleaks.status === 'passed' ? 'validated' : gitleaks.status === 'failed' ? 'failed' : 'detected',
      detectionMethod: 'external_validator',
      validatorName: gitleaks.tool,
      validatorVersion: gitleaks.version,
      validationResult: gitleaks.status,
      explanation: gitleaks.summary,
      remediation: gitleaks.status === 'failed' ? 'Remove and rotate secrets flagged by Gitleaks.' : 'No action required.',
      excerpt: gitleaks.status === 'failed' ? '[Gitleaks findings redacted]' : '',
      timestamp: now
    });
  }

  return findings;
}
