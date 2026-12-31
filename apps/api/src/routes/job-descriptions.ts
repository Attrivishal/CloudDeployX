import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { RoleDefinition } from '@roleready/shared';
import {
  matchCandidateToRole,
  parseJobDescription,
  type SkillTaxonomy
} from '@roleready/role-engine';

const CreateJobDescriptionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  text: z.string().min(20, 'Job description text must be at least 20 characters').max(50000),
  roleId: z.string().max(100).optional()
});

export function createJobDescriptionsRouter(
  taxonomy: SkillTaxonomy,
  roles: RoleDefinition[]
): Router {
  const router = Router();
  const stored = new Map<string, Record<string, unknown>>();

  router.post('/', (req, res) => {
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

    const record = {
      id,
      title: parsed.data.title || null,
      detectedSeniority: analysis.detectedSeniority,
      requiredSkills: analysis.requiredSkills,
      preferredSkills: analysis.preferredSkills,
      roleComparison,
      createdAt: new Date().toISOString()
    };
    stored.set(id, record);

    res.status(201).json({
      success: true,
      data: record
    });
  });

  return router;
}
