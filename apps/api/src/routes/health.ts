import { Router } from 'express';

export interface ReadinessDeps {
  checkDatabase?: () => Promise<boolean>;
  checkRedis?: () => Promise<boolean>;
  timeoutMs?: number;
}

type DependencyState = 'ok' | 'unhealthy' | 'not_configured';

async function runBoundedCheck(
  check: (() => Promise<boolean>) | undefined,
  timeoutMs: number
): Promise<DependencyState> {
  if (!check) return 'not_configured';
  let timer: NodeJS.Timeout | undefined;
  try {
    const ok = await Promise.race<boolean>([
      check().catch(() => false),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      })
    ]);
    return ok ? 'ok' : 'unhealthy';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createHealthRouter(deps: ReadinessDeps = {}): Router {
  const router = Router();
  const timeoutMs = deps.timeoutMs ?? 2000;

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

  router.get('/ready', async (_req, res) => {
    const [database, redis] = await Promise.all([
      runBoundedCheck(deps.checkDatabase, timeoutMs),
      runBoundedCheck(deps.checkRedis, timeoutMs)
    ]);

    const healthy = database !== 'unhealthy' && redis !== 'unhealthy';
    res.status(healthy ? 200 : 503).json({
      success: healthy,
      data: {
        status: healthy ? 'ready' : 'unavailable',
        database,
        redis
      }
    });
  });

  return router;
}
