import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(16).default('dev-only-change-me-session-secret-32chars'),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  REPO_SCAN_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  REPO_SCAN_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300_000).default(60_000),
  REPO_STALE_JOB_MS: z.coerce.number().int().min(10_000).max(900_000).default(180_000)
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}
