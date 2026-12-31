import type { RepoContext } from '../common/walker.js';
import type { TechnicalFinding } from './types.js';

export function analyzeKubernetes(ctx: RepoContext): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];

  for (const file of ctx.files) {
    if (!/\.(yml|yaml)$/i.test(file) || file.startsWith('.github/') || file.startsWith('exercises/')) {
      continue;
    }
    const content = ctx.read(file);
    if (!content) continue;
    if (!/apiVersion\s*:/i.test(content)) continue;

    const kindMatch = content.match(/kind\s*:\s*(Deployment|Service|Ingress|StatefulSet|DaemonSet|ConfigMap|Secret|HorizontalPodAutoscaler)/i);
    if (!kindMatch) continue;

    const kind = kindMatch[1];
    // Never emit Secret data or stringData values!
    if (/^Secret$/i.test(kind)) {
      findings.push({
        skillId: 'security-devsecops',
        category: 'kubernetes',
        severity: 'high',
        filePath: file,
        evidenceLevel: 'structurally_inspected',
        detectionMethod: 'kubernetes_manifest_inspection',
        validatorName: null,
        validatorVersion: null,
        validationResult: 'not_applicable',
        explanation: 'Kubernetes Secret manifest detected in repository (values redacted). Storing secrets directly in Git is unsafe.',
        remediation: 'Use External Secrets Operator, Sealed Secrets, or a cloud secrets manager instead of committing raw Secrets.',
        excerpt: 'kind: Secret [values redacted]',
        timestamp: now
      });
      continue;
    }

    const isWorkload = /^(Deployment|StatefulSet|DaemonSet)$/i.test(kind);
    const hasProbes = /livenessProbe|readinessProbe/i.test(content);
    const hasResources = /resources\s*:/i.test(content) && /limits\s*:/i.test(content);
    const hasSecurityContext = /securityContext\s*:/i.test(content);

    const missing = isWorkload
      ? [!hasProbes ? 'probes' : null, !hasResources ? 'resource limits' : null, !hasSecurityContext ? 'securityContext' : null].filter(Boolean)
      : [];

    findings.push({
      skillId: 'kubernetes-orchestration',
      category: 'kubernetes',
      severity: missing.length > 0 ? 'medium' : 'info',
      filePath: file,
      evidenceLevel: 'structurally_inspected',
      detectionMethod: 'kubernetes_manifest_inspection',
      validatorName: null,
      validatorVersion: null,
      validationResult: 'not_applicable',
      explanation: missing.length > 0
        ? `Kubernetes ${kind} detected, missing: ${missing.join(', ')}.`
        : `Kubernetes ${kind} manifest structurally inspected.`,
      remediation: missing.length > 0
        ? `Add ${missing.join(', ')} to harden the ${kind} specification.`
        : 'Validate manifests with kubeconform or kubectl --dry-run=client.',
      excerpt: `kind: ${kind}`,
      timestamp: now
    });
  }

  return findings;
}
