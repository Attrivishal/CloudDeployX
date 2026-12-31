import { Router } from 'express';
import type { RoleDefinition } from '@roleready/shared';

export function createRolesRouter(roles: RoleDefinition[]): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const { domain, seniority } = req.query;
    let filtered = roles;

    if (typeof domain === 'string' && domain.trim()) {
      filtered = filtered.filter((r) => r.domain === domain.trim().toLowerCase());
    }
    if (typeof seniority === 'string' && seniority.trim()) {
      filtered = filtered.filter((r) => r.seniority === seniority.trim().toLowerCase());
    }

    res.json({
      success: true,
      data: filtered,
      meta: {
        total: filtered.length,
        provisional: true
      }
    });
  });

  router.get('/:id', (req, res) => {
    const role = roles.find((r) => r.role_id === req.params.id);
    if (!role) {
      res.status(404).json({
        success: false,
        error: {
          code: 'ROLE_NOT_FOUND',
          message: `Role '${req.params.id}' not found.`
        }
      });
      return;
    }

    res.json({
      success: true,
      data: role
    });
  });

  return router;
}
