import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { RoleDefinition } from '@roleready/shared';
import {
  matchCandidateToRole,
  parseJobDescription,
  type SkillTaxonomy
} from '@roleready/role-engine';
import { authenticate } from '../middleware/auth.js';
import type {
  JobDescriptionRepository,
  StoredJobDescriptionRecord
} from '../repositories/types.js';

const CreateJobDescriptionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  text: z.string().min(20, 'Job description text must be at least 20 characters').max(50000),
  roleId: z.string().max(100).optional()
});

export function createJobDescriptionsRouter(
  taxonomy: SkillTaxonomy,
  roles: RoleDefinition[],
  sessionSecret: string,
  jobDescriptionsRepo: JobDescriptionRepository
): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const records = await jobDescriptionsRepo.listByUser(userId);
      res.json({
        success: true,
        data: records.map((r) => ({
          id: r.id,
          title: r.title,
          detectedSeniority: r.detectedSeniority,
          requiredSkills: r.requiredSkills,
          preferredSkills: r.preferredSkills,
          roleComparison: r.roleComparison,
          createdAt: r.createdAt
        })),
        meta: { total: records.length }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const id = String(req.params.id);
      const record = await jobDescriptionsRepo.findById(id);
      if (!record) {
        res.status(404).json({
          success: false,
          error: { code: 'JOB_DESCRIPTION_NOT_FOUND', message: `Job description '${id}' not found.` }
        });
        return;
      }

      if (record.ownerUserId !== userId) {
        res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have access to this job description.' }
        });
        return;
      }

      res.json({
        success: true,
        data: {
          id: record.id,
          title: record.title,
          detectedSeniority: record.detectedSeniority,
          requiredSkills: record.requiredSkills,
          preferredSkills: record.preferredSkills,
          roleComparison: record.roleComparison,
          createdAt: record.createdAt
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

      const parsed = CreateJobDescriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid job description payload.',
            details: parsed.error.flatten()
          }
        });
        return;
      }

      const analysis = parseJobDescription(parsed.data.text, taxonomy);
      const id = crypto.randomUUID();

      let roleComparison = null;
      if (parsed.data.roleId) {
        const targetRole = roles.find((r) => r.role_id === parsed.data.roleId);
        if (targetRole) {
          const jdSkillIds = new Set(analysis.allDetectedSkills.map((s) => s.skillId));
          roleComparison = matchCandidateToRole(jdSkillIds, targetRole, analysis.detectedSeniority);
        }
      }

      const record: StoredJobDescriptionRecord = {
        id,
        ownerUserId: userId,
        title: parsed.data.title || null,
        rawText: parsed.data.text,
        detectedSeniority: analysis.detectedSeniority,
        requiredSkills: analysis.requiredSkills,
        preferredSkills: analysis.preferredSkills,
        roleComparison,
        createdAt: new Date().toISOString()
      };
      await jobDescriptionsRepo.create(record);

      res.status(201).json({
        success: true,
        data: {
          id: record.id,
          title: record.title,
          detectedSeniority: record.detectedSeniority,
          requiredSkills: record.requiredSkills,
          preferredSkills: record.preferredSkills,
          roleComparison: record.roleComparison,
          createdAt: record.createdAt
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
