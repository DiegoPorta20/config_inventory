import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3100),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60),
  JWT_REFRESH_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(7 * 24 * 60 * 60),
  COOKIE_SECURE: z.stringbool().default(false),
  RUN_MIGRATIONS: z.stringbool().default(false),
  WEB_DIST_DIR: z.string().optional(),
  /**
   * IANA time zone that decides what "today" is for subscription dates (due dates, grace days,
   * payments). Peru has no daylight saving, so America/Lima is a fixed UTC-5.
   */
  BUSINESS_TIMEZONE: z
    .string()
    .min(1)
    .default('America/Lima')
    .refine(isValidTimeZone, 'Not a valid IANA time zone'),
  /** Number of reverse proxies in front of the app (0 = none), so client IPs are read correctly. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  /** inventory sends this key when it asks for a company's configuration. */
  SERVICE_API_KEY: z.string().min(32),
  /** Where the inventory API lives, and the key its /api/internal/* routes expect. */
  INVENTORY_URL: z.string().url(),
  INVENTORY_INTERNAL_KEY: z.string().min(32),
  SUPER_ADMIN_EMAIL: z.string().email().optional(),
  SUPER_ADMIN_PASSWORD: z.string().min(8).optional(),
  SUPER_ADMIN_NAME: z.string().min(1).default('Super administrator'),
});

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export function loadDotEnvFile(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  const found = candidates.find((file) => existsSync(file));
  if (found) process.loadEnvFile(found);
}
