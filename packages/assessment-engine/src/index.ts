import crypto from 'node:crypto';
import {
  REALITY_CHECK_DISCLAIMER,
  type ConfidenceLevel,
  type EvidenceState,
  type ImportanceLevel,
  type RoleDefinition,
  type RoleRequirement
} from '@roleready/shared';

export const ASSESSMENT_ENGINE_VERSION = '1.0.0';

export type EngineEvidenceSource =
  | 'resume'
  | 'job_description'
  | 'github'
  | 'project'
  | 'validator'
  | 'practical_assessment'
  | 'user_claim';

export type EvidenceStrength = 'verified' | 'explicit' | 'claimed';

export interface EvidenceItem {
  id: string;
  skillId: string;
  source: EngineEvidenceSource;
  location: string;
  excerpt: string;
  validationMethod: string | null;
  validationResult: 'passed' | 'failed' | 'not_run' | 'not_applicable';
  strength: EvidenceStrength;
  timestamp: string;
}

export interface EngineFinding {
  id: string;
  skillId: string;
  skillName: string;
  importance: ImportanceLevel;
  requiredLevel: string;
  weight: number;
  status: EvidenceState;
  skillScore: number;
  confidence: ConfidenceLevel;
  evidenceCount: number;
  contradictory: boolean;
  evidenceSource: EngineEvidenceSource | null;
  evidenceLocation: string | null;
  validationMethod: string | null;
  validationResult: 'passed' | 'failed' | 'not_run' | 'not_applicable';
  explanation: string;
  recommendation: string;
}

export interface EngineRecommendation {
  id: string;
  findingId: string;
  skillId: string;
  priority: ImportanceLevel;
  reason: string;
  specificAction: string;
  expectedEvidence: string;
  verificationMethod: string;
}

export interface AssessmentOutput {
  assessmentVersion: string;
  roleId: string;
  roleTitle: string;
  roleVersion: string;
  provisional: boolean;
  inputHash: string;
  overallScore: number;
  requiredSkillCoverage: number;
  preferredSkillCoverage: number;
  evidenceQuality: number;
  evidenceCoverage: number;
  confidenceScore: number;
  confidence: ConfidenceLevel;
  duplicateEvidenceRemoved: number;
  contradictionCount: number;
  domainScores: Record<string, number>;
  findings: EngineFinding[];
  recommendations: EngineRecommendation[];
  summary: string;
  limitations: string;
}

const STATE_CREDITS: Record<EvidenceState, number> = {
  demonstrated: 1.0,
  partially_demonstrated: 0.6,
  claimed_unverified: 0.25,
  not_demonstrated: 0.0,
  not_assessed: 0.0
};

const STRENGTH_QUALITY: Record<EvidenceStrength, number> = {
  verified: 100,
  explicit: 70,
  claimed: 30
};

const ACTION_LIBRARY: Record<string, { action: string; expected: string; verify: string }> = {
  'ci-cd-pipelines': {
    action: 'Create a GitHub Actions workflow with least-privilege permissions:, dependency caching, automated linting, tests, and pinned @v4+ action tags.',
    expected: 'Version-controlled .github/workflows/*.yml with passing run history.',
    verify: 'actionlint + successful GitHub Actions workflow execution.'
  },
  'docker-containers': {
    action: 'Add a pinned Alpine/distroless Dockerfile using multi-stage or production-only installs, non-root USER, HEALTHCHECK, and .dockerignore.',
    expected: 'Hardened Dockerfile and .dockerignore that build and run cleanly.',
    verify: 'hadolint + docker build + container health probe check.'
  },
  'terraform-iac': {
    action: 'Author modular Terraform (*.tf) with pinned required_version, variables.tf, outputs.tf, remote state backend/locking, and dev/prod .tfvars.',
    expected: 'Structured infra/ directory separating environment configs.',
    verify: 'terraform fmt -check + terraform validate + terraform plan.'
  },
  'kubernetes-orchestration': {
    action: 'Define Kubernetes manifests or a Helm chart with Deployments, Services, resource requests/limits, and liveness/readiness probes.',
    expected: 'Versioned k8s/ manifests or Chart.yaml with health probes.',
    verify: 'kubectl apply --dry-run=client or kubeconform validation.'
  },
  'observability-monitoring': {
    action: 'Expose /health readiness and /metrics Prometheus endpoints, add Grafana dashboard JSON, and define alert rules with meaningful thresholds.',
    expected: 'Instrumentated endpoints plus monitoring/alerts.yml config.',
    verify: 'Endpoint HTTP check + Prometheus rule validation.'
  },
  'security-devsecops': {
    action: 'Add explicit least-privilege IAM/token permissions, secret scanning, and dependency/container vulnerability scanning in CI.',
    expected: 'Clean security scan output with zero hardcoded credentials.',
    verify: 'Trivy/Gitleaks scan + CI permissions review.'
  }
};

function defaultAction(skillId: string, requiredLevel: string) {
  return (
    ACTION_LIBRARY[skillId] || {
      action: `Build a small, documented implementation demonstrating ${skillId} at ${requiredLevel} level and link it from your project/resume.`,
      expected: `Concrete code, configuration, or written project evidence referencing ${skillId}.`,
      verify: 'Repository review or structured technical assessment.'
    }
  );
}

/**
 * Deduplicates evidence by semantic provenance so repeating identical claims cannot inflate scores.
 */
export function deduplicateEvidence(items: EvidenceItem[]): {
  unique: EvidenceItem[];
  removedCount: number;
} {
  const seen = new Set<string>();
  const unique: EvidenceItem[] = [];

  for (const item of items) {
    const normalizedExcerpt = item.excerpt.trim().toLowerCase().replace(/\s+/g, ' ');
    const key = [
      item.skillId.toLowerCase(),
      item.source,
      item.location.trim().toLowerCase(),
      item.validationResult,
      normalizedExcerpt
    ].join('|');

    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  return { unique, removedCount: items.length - unique.length };
}

function classifySkillEvidence(items: EvidenceItem[]): {
  status: EvidenceState;
  contradictory: boolean;
  confidence: ConfidenceLevel;
  explanation: string;
} {
  if (items.length === 0) {
    return {
      status: 'not_assessed',
      contradictory: false,
      confidence: 'low',
      explanation: 'No evidence was submitted for this requirement. Missing evidence does not prove lack of skill.'
    };
  }

  const hasPassed = items.some((i) => i.validationResult === 'passed' || i.source === 'practical_assessment' && i.validationResult !== 'failed');
  const hasFailed = items.some((i) => i.validationResult === 'failed');
  const contradictory = hasPassed && hasFailed;

  const explicitSources = new Set(
    items.filter((i) => i.strength === 'explicit' || i.strength === 'verified').map((i) => i.source)
  );
  const hasClaimOnly = items.every((i) => i.strength === 'claimed' || i.source === 'user_claim');

  if (contradictory) {
    return {
      status: 'partially_demonstrated',
      contradictory: true,
      confidence: 'low',
      explanation: 'Contradictory evidence detected: both passing and failing validation results exist for this skill.'
    };
  }

  if (hasFailed && !hasPassed) {
    return {
      status: 'not_demonstrated',
      contradictory: false,
      confidence: 'medium',
      explanation: 'Validation explicitly failed with no compensating passing evidence.'
    };
  }

  if (hasPassed || explicitSources.size >= 2) {
    return {
      status: 'demonstrated',
      contradictory: false,
      confidence: hasPassed ? 'high' : 'medium',
      explanation: hasPassed
        ? 'Verified by passing validation or practical assessment evidence.'
        : `Supported by explicit evidence across ${explicitSources.size} independent sources.`
    };
  }

  if (explicitSources.size === 1) {
    return {
      status: 'partially_demonstrated',
      contradictory: false,
      confidence: 'medium',
      explanation: `Supported by explicit evidence from a single source (${[...explicitSources][0]}), without independent validator verification.`
    };
  }

  if (hasClaimOnly) {
    return {
      status: 'claimed_unverified',
      contradictory: false,
      confidence: 'low',
      explanation: 'Skill is claimed without supporting project, repository, or validated evidence.'
    };
  }

  return {
    status: 'not_assessed',
    contradictory: false,
    confidence: 'low',
    explanation: 'Evidence could not establish competency status.'
  };
}

function computeInputHash(role: RoleDefinition, uniqueEvidence: EvidenceItem[]): string {
  const canonical = JSON.stringify({
    engineVersion: ASSESSMENT_ENGINE_VERSION,
    roleId: role.role_id,
    roleVersion: role.version,
    requirements: role.requirements,
    evidence: uniqueEvidence
      .map((e) => ({
        skillId: e.skillId,
        source: e.source,
        location: e.location,
        validationResult: e.validationResult,
        strength: e.strength,
        excerpt: e.excerpt
      }))
      .sort((a, b) => a.skillId.localeCompare(b.skillId) || a.location.localeCompare(b.location))
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function mapConfidenceLevel(score: number): ConfidenceLevel {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

/**
 * Runs a deterministic, explainable, versioned assessment against a RoleDefinition.
 */
export function evaluateAssessment(
  role: RoleDefinition,
  rawEvidence: EvidenceItem[],
  skillNames: Record<string, string> = {}
): AssessmentOutput {
  const { unique, removedCount } = deduplicateEvidence(rawEvidence);
  const bySkill = new Map<string, EvidenceItem[]>();
  for (const item of unique) {
    const list = bySkill.get(item.skillId) || [];
    list.push(item);
    bySkill.set(item.skillId, list);
  }

  let totalWeight = 0;
  let weightedScoreSum = 0;
  let requiredTotal = 0;
  let requiredCovered = 0;
  let preferredTotal = 0;
  let preferredCovered = 0;
  let assessedCount = 0;
  let verifiedCount = 0;
  let contradictionCount = 0;

  const domainBuckets: Record<string, { earned: number; max: number }> = {};
  const findings: EngineFinding[] = [];
  const recommendations: EngineRecommendation[] = [];

  for (const req of role.requirements) {
    const items = bySkill.get(req.skill_id) || [];
    const classification = classifySkillEvidence(items);
    const credit = STATE_CREDITS[classification.status];
    const skillScore = Math.round(credit * 100);

    totalWeight += req.weight;
    weightedScoreSum += credit * req.weight;

    if (classification.status !== 'not_assessed') {
      assessedCount++;
    }
    if (classification.contradictory) {
      contradictionCount++;
    }
    if (items.some((i) => i.strength === 'verified' && i.validationResult === 'passed')) {
      verifiedCount++;
    }

    const isRequired = req.importance === 'critical' || req.importance === 'high';
    const isCovered =
      classification.status === 'demonstrated' || classification.status === 'partially_demonstrated';
    if (isRequired) {
      requiredTotal++;
      if (isCovered) requiredCovered++;
    } else {
      preferredTotal++;
      if (isCovered) preferredCovered++;
    }

    const bucketKey = role.domain;
    if (!domainBuckets[bucketKey]) domainBuckets[bucketKey] = { earned: 0, max: 0 };
    domainBuckets[bucketKey].earned += credit * req.weight;
    domainBuckets[bucketKey].max += req.weight;

    const primary = items[0] || null;
    const actionMeta = defaultAction(req.skill_id, req.required_level);
    const findingId = `finding-${req.skill_id}`;
    const skillName = skillNames[req.skill_id] || req.skill_id;

    findings.push({
      id: findingId,
      skillId: req.skill_id,
      skillName,
      importance: req.importance,
      requiredLevel: req.required_level,
      weight: req.weight,
      status: classification.status,
      skillScore,
      confidence: classification.confidence,
      evidenceCount: items.length,
      contradictory: classification.contradictory,
      evidenceSource: primary ? primary.source : null,
      evidenceLocation: primary ? primary.location : null,
      validationMethod: primary ? primary.validationMethod : null,
      validationResult: primary ? primary.validationResult : 'not_applicable',
      explanation: classification.explanation,
      recommendation: classification.status === 'demonstrated' ? 'No immediate action required.' : actionMeta.action
    });

    if (classification.status !== 'demonstrated') {
      recommendations.push({
        id: `rec-${req.skill_id}`,
        findingId,
        skillId: req.skill_id,
        priority: req.importance,
        reason: `${skillName} is ${classification.status.replace(/_/g, ' ')} for ${role.title} (${req.importance} importance).`,
        specificAction: actionMeta.action,
        expectedEvidence: actionMeta.expected,
        verificationMethod: actionMeta.verify
      });
    }
  }

  const overallScore = totalWeight > 0 ? Math.round((weightedScoreSum / totalWeight) * 100) : 0;
  const requiredSkillCoverage = requiredTotal > 0 ? Math.round((requiredCovered / requiredTotal) * 100) : 100;
  const preferredSkillCoverage = preferredTotal > 0 ? Math.round((preferredCovered / preferredTotal) * 100) : 100;
  const evidenceCoverage = role.requirements.length > 0
    ? Math.round((assessedCount / role.requirements.length) * 100)
    : 0;

  const qualitySum = unique.reduce((sum, item) => sum + STRENGTH_QUALITY[item.strength], 0);
  const evidenceQuality = unique.length > 0 ? Math.round(qualitySum / unique.length) : 0;

  // Confidence strictly measures evidence coverage and verification reliability, NOT raw score.
  const verificationRatio = role.requirements.length > 0 ? (verifiedCount / role.requirements.length) * 100 : 0;
  const rawConfidence = evidenceCoverage * 0.65 + verificationRatio * 0.35 - contradictionCount * 15;
  const confidenceScore = Math.max(0, Math.min(100, Math.round(rawConfidence)));
  const confidence = mapConfidenceLevel(confidenceScore);

  const priorityRank: Record<ImportanceLevel, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    optional: 3
  };
  recommendations.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  const domainScores: Record<string, number> = {};
  for (const [k, v] of Object.entries(domainBuckets)) {
    domainScores[k] = v.max > 0 ? Math.round((v.earned / v.max) * 100) : 0;
  }

  return {
    assessmentVersion: ASSESSMENT_ENGINE_VERSION,
    roleId: role.role_id,
    roleTitle: role.title,
    roleVersion: role.version,
    provisional: role.provisional,
    inputHash: computeInputHash(role, unique),
    overallScore,
    requiredSkillCoverage,
    preferredSkillCoverage,
    evidenceQuality,
    evidenceCoverage,
    confidenceScore,
    confidence,
    duplicateEvidenceRemoved: removedCount,
    contradictionCount,
    domainScores,
    findings,
    recommendations,
    summary: `Assessed against ${role.title} (v${role.version}, provisional weights): overall score ${overallScore}/100 with ${confidence} confidence (${evidenceCoverage}% evidence coverage).`,
    limitations: REALITY_CHECK_DISCLAIMER
  };
}

export type { RoleRequirement };
