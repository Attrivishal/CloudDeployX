import { z } from 'zod';

/**
 * Core RoleReady domain definitions shared across API, web, and engines.
 * Why: Single source of truth for runtime validation (Zod) and static types (TypeScript).
 */

export const CareerDomainSchema = z.enum(['devops', 'cloud', 'software', 'data']);
export type CareerDomain = z.infer<typeof CareerDomainSchema>;

export const SenioritySchema = z.enum(['junior', 'mid', 'senior']);
export type Seniority = z.infer<typeof SenioritySchema>;

export const EvidenceStateSchema = z.enum([
  'demonstrated',
  'partially_demonstrated',
  'claimed_unverified',
  'not_demonstrated',
  'not_assessed'
]);
export type EvidenceState = z.infer<typeof EvidenceStateSchema>;

export const ConfidenceLevelSchema = z.enum(['low', 'medium', 'high']);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const ImportanceLevelSchema = z.enum(['critical', 'high', 'medium', 'optional']);
export type ImportanceLevel = z.infer<typeof ImportanceLevelSchema>;

export const SkillLevelSchema = z.enum(['foundational', 'intermediate', 'advanced']);
export type SkillLevel = z.infer<typeof SkillLevelSchema>;

export const EvidenceSourceSchema = z.enum([
  'resume',
  'github',
  'project',
  'job_description',
  'practical_assessment'
]);
export type EvidenceSource = z.infer<typeof EvidenceSourceSchema>;

export const RoleRequirementSchema = z.object({
  skill_id: z.string().min(1),
  importance: ImportanceLevelSchema,
  required_level: SkillLevelSchema,
  weight: z.number().positive(),
  acceptable_evidence: z.array(EvidenceSourceSchema).min(1)
});
export type RoleRequirement = z.infer<typeof RoleRequirementSchema>;

export const RoleDefinitionSchema = z.object({
  role_id: z.string().min(1),
  title: z.string().min(1),
  domain: CareerDomainSchema,
  seniority: SenioritySchema,
  version: z.string().default('1.0.0'),
  provisional: z.boolean().default(true),
  description: z.string().min(1),
  requirements: z.array(RoleRequirementSchema).min(1)
});
export type RoleDefinition = z.infer<typeof RoleDefinitionSchema>;

export const AssessmentFindingSchema = z.object({
  skillId: z.string(),
  skillName: z.string(),
  status: EvidenceStateSchema,
  evidenceSource: EvidenceSourceSchema.nullable(),
  evidenceLocation: z.string().nullable(),
  validationMethod: z.string().nullable(),
  validationResult: z.enum(['passed', 'failed', 'not_run', 'not_applicable']),
  confidence: ConfidenceLevelSchema,
  explanation: z.string(),
  recommendation: z.string()
});
export type AssessmentFinding = z.infer<typeof AssessmentFindingSchema>;

export const RegisterInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10, 'Password must be at least 10 characters'),
  fullName: z.string().min(2).max(120)
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const LoginInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const ApiResponseSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.boolean(),
    data: dataSchema.optional(),
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().optional()
      })
      .optional(),
    meta: z.record(z.string(), z.unknown()).optional()
  });

export const REALITY_CHECK_DISCLAIMER =
  'Static resume and repository analysis evaluates documented and verifiable tooling signals. ' +
  'It cannot establish complete technical competence or predict hiring outcomes. ' +
  'Real engineering roles also assess live debugging, system trade-offs, communication, and production ownership.';
