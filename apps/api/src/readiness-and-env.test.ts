import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEV_DEFAULT_SESSION_SECRET, loadEnv } from './config/env.js';
import { createHealthRouter } from './routes/health.js';

describe('Task F Fix 1: Production SESSION_SECRET validation', () => {
  it('rejects missing SESSION_SECRET in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET is required/i);
  });

  it('rejects the development default SESSION_SECRET in production without leaking it', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', SESSION_SECRET: DEV_DEFAULT_SESSION_SECRET })
    ).toThrow(/development default/i);
    try {
      loadEnv({ NODE_ENV: 'production', SESSION_SECRET: DEV_DEFAULT_SESSION_SECRET });
    } catch (err) {
      expect((err as Error).message).not.toContain(DEV_DEFAULT_SESSION_SECRET);
    }
  });

  it('rejects short SESSION_SECRET in production (< 32 chars)', () => {
    const weak = 'too-short-secret-12345';
    expect(() => loadEnv({ NODE_ENV: 'production', SESSION_SECRET: weak })).toThrow(/32 characters/i);
    try {
      loadEnv({ NODE_ENV: 'production', SESSION_SECRET: weak });
    } catch (err) {
      expect((err as Error).message).not.toContain(weak);
    }
  });

  it('accepts a strong 32+ char SESSION_SECRET in production', () => {
    const strong = 'a-strong-random-production-session-secret-0123456789';
    const env = loadEnv({ NODE_ENV: 'production', SESSION_SECRET: strong });
    expect(env.SESSION_SECRET).toBe(strong);
  });

  it('preserves default SESSION_SECRET in development and test', () => {
    expect(loadEnv({ NODE_ENV: 'development' }).SESSION_SECRET).toBe(DEV_DEFAULT_SESSION_SECRET);
    expect(loadEnv({ NODE_ENV: 'test' }).SESSION_SECRET).toBe(DEV_DEFAULT_SESSION_SECRET);
  });
});

describe('Task F Fix 2: Real /api/v1/ready dependency checks', () => {
  function appWith(deps: Parameters<typeof createHealthRouter>[0]) {
    const app = express();
    app.use('/api/v1', createHealthRouter(deps));
    return app;
  }

  it('returns 200 when both PostgreSQL and Redis are healthy', async () => {
    const app = appWith({
      checkDatabase: async () => true,
      checkRedis: async () => true
    });
    const res = await request(app).get('/api/v1/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { status: 'ready', database: 'ok', redis: 'ok' }
    });
  });

  it('returns 503 when PostgreSQL is unavailable without leaking connection details', async () => {
    const app = appWith({
      checkDatabase: async () => {
        throw new Error('connect ECONNREFUSED postgres://secret:pass@db.internal:5432/prod');
      },
      checkRedis: async () => true
    });
    const res = await request(app).get('/api/v1/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      data: { status: 'unavailable', database: 'unhealthy', redis: 'ok' }
    });
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(JSON.stringify(res.body)).not.toContain('db.internal');
  });

  it('returns 503 when Redis is unavailable or times out', async () => {
    const app = appWith({
      checkDatabase: async () => true,
      checkRedis: async () => new Promise<boolean>(() => undefined),
      timeoutMs: 100
    });
    const res = await request(app).get('/api/v1/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      data: { status: 'unavailable', database: 'ok', redis: 'unhealthy' }
    });
  });
});
