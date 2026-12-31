import { Router } from 'express';

export function createHealthRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        service: '@roleready/api',
        uptimeSeconds: Number(process.uptime().toFixed(2)),
        timestamp: new Date().toISOString()
      }
    });
  });

  router.get('/ready', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ready',
        database: process.env.DATABASE_URL ? 'configured' : 'in_memory_dev_mode'
      }
    });
  });

  return router;
}
