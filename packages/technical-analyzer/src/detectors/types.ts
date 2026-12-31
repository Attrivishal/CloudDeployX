export type FindingSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type EvidenceLevel = 'detected' | 'structurally_inspected' | 'validated' | 'failed';

export interface TechnicalFinding {
  skillId: string;
  category: 'docker' | 'terraform' | 'kubernetes' | 'cicd' | 'security' | 'testing' | 'observability';
  severity: FindingSeverity;
  filePath: string;
  evidenceLevel: EvidenceLevel;
  detectionMethod: string;
  validatorName: string | null;
  validatorVersion: string | null;
  validationResult: 'passed' | 'failed' | 'not_run' | 'not_applicable';
  explanation: string;
  remediation: string;
  excerpt: string;
  timestamp: string;
}
