import { z } from 'zod';

export const DEV_DEFAULT_SESSION_SECRET = 'dev-only-change-me-session-secret-32chars';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(16).optional(),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  REPO_SCAN_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  REPO_SCAN_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300_000).default(60_000),
  REPO_STALE_JOB_MS: z.coerce.number().int().min(10_000).max(900_000).default(180_000)
});

export type AppEnv = Omit<z.infer<typeof EnvSchema>, 'SESSION_SECRET'> & {
  SESSION_SECRET: string;
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (!data.SESSION_SECRET) {
      throw new Error('SESSION_SECRET is required in production mode.');
    }
    if (data.SESSION_SECRET === DEV_DEFAULT_SESSION_SECRET) {
      throw new Error('SESSION_SECRET must not use the development default in production mode.');
    }
    if (data.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be at least 32 characters in production mode.');
    }
    return { ...data, SESSION_SECRET: data.SESSION_SECRET };
  }

  return {
    ...data,
    SESSION_SECRET: data.SESSION_SECRET || DEV_DEFAULT_SESSION_SECRET
  };
}
