import crypto from 'node:crypto';
import type { EvidenceItem } from '@roleready/assessment-engine';
import type { TechnicalFinding } from '../detectors/types.js';

/**
 * Converts TechnicalFinding records into @roleready/assessment-engine EvidenceItems.
 * Why: Keeps scoring solely in assessment-engine; technical-analyzer never duplicates scoring logic.
 */
export function findingsToEvidence(
  repositoryLabel: string,
  findings: TechnicalFinding[]
): EvidenceItem[] {
  return findings.map((f) => {
    const isVerified = f.evidenceLevel === 'validated' && f.validationResult === 'passed';
    const isFailed = f.validationResult === 'failed';
    const strength = isVerified || isFailed ? 'verified' : f.evidenceLevel === 'structurally_inspected' ? 'explicit' : 'claimed';

    return {
      id: crypto.randomUUID(),
      skillId: f.skillId,
      source: f.detectionMethod === 'external_validator' ? 'validator' : 'github',
      location: `${repositoryLabel}:${f.filePath}`,
      excerpt: f.excerpt,
      validationMethod: f.validatorName || f.detectionMethod,
      validationResult: f.validationResult,
      strength,
      timestamp: f.timestamp
    };
  });
}
