import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { evaluateAssessment, type AssessmentOutput, type EvidenceItem } from '@roleready/assessment-engine';
import type { RoleDefinition } from '@roleready/shared';
import type { SkillTaxonomy } from '@roleready/role-engine';
import { verifyToken } from '../security/crypto.js';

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
  evidence: z.array(EvidenceInputSchema).max(200)
});

interface StoredAssessment {
  id: string;
  ownerUserId: string;
  createdAt: string;
  result: AssessmentOutput;
}

function authenticate(req: Request, res: Response, sessionSecret: string): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Valid Bearer token is required.' }
    });
    return null;
  }
  const payload = verifyToken(header.slice(7), sessionSecret);
  if (!payload) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Token is invalid or expired.' }
    });
    return null;
  }
  return payload.sub;
}

export function createAssessmentsRouter(
  roles: RoleDefinition[],
  taxonomy: SkillTaxonomy,
  sessionSecret: string
): Router {
  const router = Router();
  const store = new Map<string, StoredAssessment>();
  const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));

  router.post('/', (req, res) => {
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

    const now = new Date().toISOString();
    const evidenceItems: EvidenceItem[] = parsed.data.evidence.map((e) => ({
      id: crypto.randomUUID(),
      ...e,
      timestamp: now
    }));

    const result = evaluateAssessment(role, evidenceItems, skillNames);
    const id = crypto.randomUUID();
    store.set(id, { id, ownerUserId: userId, createdAt: now, result });

    res.status(201).json({
      success: true,
      data: { id, createdAt: now, ...result },
      meta: {
        persistenceMode: process.env.DATABASE_URL ? 'postgresql' : 'in_memory_dev_mode'
      }
    });
  });

  function loadOwned(req: Request, res: Response): StoredAssessment | null {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return null;

    const id = String(req.params.id);
    const record = store.get(id);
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

  router.get('/:id', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: { id: record.id, createdAt: record.createdAt, ...record.result },
      meta: { persistenceMode: process.env.DATABASE_URL ? 'postgresql' : 'in_memory_dev_mode' }
    });
  });

  router.get('/:id/findings', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: record.result.findings
    });
  });

  router.get('/:id/recommendations', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: record.result.recommendations
    });
  });

  return router;
}
