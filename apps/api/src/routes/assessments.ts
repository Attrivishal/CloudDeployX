import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { evaluateAssessment, type EvidenceItem } from '@roleready/assessment-engine';
import type { RoleDefinition } from '@roleready/shared';
import type { SkillTaxonomy } from '@roleready/role-engine';
import { authenticate } from '../middleware/auth.js';
import type {
  AssessmentRepository,
  JobDescriptionRepository,
  StoredAssessmentRecord
} from '../repositories/types.js';

const EvidenceInputSchema = z.object({
  skillId: z.string().min(1).max(100),
  source: z.enum([
    'resume',
    'job_description',
    'github',
    'project',
    'validator',
    'practical_assessment',
    'user_claim'
  ]),
  location: z.string().min(1).max(300),
  excerpt: z.string().max(1000).default(''),
  validationMethod: z.string().max(100).nullable().default(null),
  validationResult: z.enum(['passed', 'failed', 'not_run', 'not_applicable']).default('not_applicable'),
  strength: z.enum(['verified', 'explicit', 'claimed']).default('claimed')
});

const CreateAssessmentSchema = z.object({
  roleId: z.string().min(1).max(100),
  jobDescriptionId: z.string().uuid().optional(),
  evidence: z.array(EvidenceInputSchema).max(200)
});

export function createAssessmentsRouter(
  roles: RoleDefinition[],
  taxonomy: SkillTaxonomy,
  sessionSecret: string,
  assessmentsRepo: AssessmentRepository,
  persistenceMode: 'postgresql' | 'in_memory_dev_mode',
  jobDescriptionsRepo?: JobDescriptionRepository
): Router {
  const router = Router();
  const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));

  router.get('/', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const records = await assessmentsRepo.listByUser(userId);
      const items = records.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        roleId: r.result.roleId,
        roleTitle: r.result.roleTitle,
        roleVersion: r.result.roleVersion,
        assessmentVersion: r.result.assessmentVersion,
        overallScore: r.result.overallScore,
        evidenceCoverage: r.result.evidenceCoverage,
        requiredSkillCoverage: r.result.requiredSkillCoverage,
        preferredSkillCoverage: r.result.preferredSkillCoverage,
        confidenceScore: r.result.confidenceScore,
        confidence: r.result.confidence
      }));

      res.json({
        success: true,
        data: items,
        meta: {
          total: items.length,
          persistenceMode
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const parsed = CreateAssessmentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid assessment request.',
            details: parsed.error.flatten()
          }
        });
        return;
      }

      const role = roles.find((r) => r.role_id === parsed.data.roleId);
      if (!role) {
        res.status(404).json({
          success: false,
          error: { code: 'ROLE_NOT_FOUND', message: `Role '${parsed.data.roleId}' not found.` }
        });
        return;
      }

      let verifiedJdId: string | null = null;
      if (parsed.data.jobDescriptionId && jobDescriptionsRepo) {
        const jd = await jobDescriptionsRepo.findById(parsed.data.jobDescriptionId);
        if (!jd) {
          res.status(404).json({
            success: false,
            error: {
              code: 'JOB_DESCRIPTION_NOT_FOUND',
              message: `Job description '${parsed.data.jobDescriptionId}' not found.`
            }
          });
          return;
        }
        if (jd.ownerUserId !== userId) {
          res.status(403).json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You do not have access to this job description.'
            }
          });
          return;
        }
        verifiedJdId = jd.id;
      }

      const now = new Date().toISOString();
      const evidenceItems: EvidenceItem[] = parsed.data.evidence.map((e) => ({
        id: crypto.randomUUID(),
        ...e,
        timestamp: now
      }));

      const result = evaluateAssessment(role, evidenceItems, skillNames);
      const id = crypto.randomUUID();
      await assessmentsRepo.create({
        id,
        ownerUserId: userId,
        jobDescriptionId: verifiedJdId,
        createdAt: now,
        result
      });

      res.status(201).json({
        success: true,
        data: { id, createdAt: now, jobDescriptionId: verifiedJdId, ...result },
        meta: { persistenceMode, jobDescriptionId: verifiedJdId }
      });
    } catch (err) {
      next(err);
    }
  });

  async function loadOwned(req: Request, res: Response): Promise<StoredAssessmentRecord | null> {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return null;

    const id = String(req.params.id);
    const record = await assessmentsRepo.findById(id);
    if (!record) {
      res.status(404).json({
        success: false,
        error: { code: 'ASSESSMENT_NOT_FOUND', message: `Assessment '${id}' not found.` }
      });
      return null;
    }

    if (record.ownerUserId !== userId) {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have access to this assessment.' }
      });
      return null;
    }

    return record;
  }

  router.get('/:id', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
      if (!record) return;
      res.json({
        success: true,
        data: { id: record.id, createdAt: record.createdAt, ...record.result },
        meta: { persistenceMode }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/findings', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
      if (!record) return;
      res.json({
        success: true,
        data: record.result.findings
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/recommendations', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
      if (!record) return;
      res.json({
        success: true,
        data: record.result.recommendations
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/report', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
      if (!record) return;

      const r = record.result;
      const markdown = [
        `# RoleReady Assessment Report — ${r.roleTitle}`,
        '',
        `- **Assessment ID:** \`${record.id}\``,
        `- **Assessment Version:** \`${r.assessmentVersion}\``,
        `- **Role Version:** \`${r.roleVersion}\` (provisional: ${r.provisional})`,
        `- **Date:** ${record.createdAt}`,
        `- **Input Hash:** \`${r.inputHash}\``,
        `- **Overall Score:** **${r.overallScore}/100**`,
        `- **Required Skill Coverage:** ${r.requiredSkillCoverage}%`,
        `- **Preferred Skill Coverage:** ${r.preferredSkillCoverage}%`,
        `- **Evidence Coverage:** ${r.evidenceCoverage}%`,
        `- **Confidence:** **${r.confidence.toUpperCase()}** (${r.confidenceScore}/100)`,
        '',
        `> ${r.limitations}`,
        '',
        '## Findings',
        '| Skill | Importance | Status | Score | Confidence | Source |',
        '|---|---|---|---:|---|---|',
        ...r.findings.map(
          (f) =>
            `| ${f.skillName} | ${f.importance} | ${f.status} | ${f.skillScore} | ${f.confidence} | ${f.evidenceSource || 'none'} |`
        ),
        '',
        '## Priority Recommendations',
        ...r.recommendations.map(
          (rec) =>
            `- **[${rec.priority.toUpperCase()}] ${rec.skillId}:** ${rec.specificAction} *(Verify: ${rec.verificationMethod})*`
        )
      ].join('\n');

      res.json({
        success: true,
        data: {
          id: record.id,
          createdAt: record.createdAt,
          ...r,
          markdown
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
