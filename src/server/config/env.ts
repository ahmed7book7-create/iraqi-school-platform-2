import { z } from 'zod';

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const optionalBoolean = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return value;
}, z.boolean().optional());

export function extractDatabaseUsername(connectionString: string): string | null {
  try {
    const parsed = new URL(connectionString);
    return parsed.username ? decodeURIComponent(parsed.username) : null;
  } catch {
    return null;
  }
}

export function isValidUrlString(value: string): boolean {
  try {
    const parsed = new URL(value);
    return Boolean(parsed.protocol);
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: optionalUrl,
    POSTGRES_MIGRATOR_USER: optionalNonEmptyString,
    DATABASE_URL: optionalNonEmptyString,
    MIGRATION_DATABASE_URL: optionalNonEmptyString,
    S3_ENDPOINT: optionalUrl,
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(1).default('isp-documents'),
    MINIO_ROOT_USER: optionalNonEmptyString,
    S3_ACCESS_KEY_ID: optionalNonEmptyString,
    S3_SECRET_ACCESS_KEY: optionalNonEmptyString,
    S3_FORCE_PATH_STYLE: optionalBoolean.default(true),
    SESSION_SECRET: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(16).optional(),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.DATABASE_URL) {
      if (!isValidUrlString(data.DATABASE_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL must be a valid PostgreSQL connection URI.',
        });
      } else {
        const dbUser = extractDatabaseUsername(data.DATABASE_URL);
        const migratorUser = data.POSTGRES_MIGRATOR_USER ?? 'isp_migrator';
        if (dbUser === 'isp_migrator' || dbUser === migratorUser) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL must not use the migrator account (isp_migrator).',
          });
        }
      }
    }

    if (
      data.S3_ACCESS_KEY_ID &&
      data.MINIO_ROOT_USER &&
      data.S3_ACCESS_KEY_ID === data.MINIO_ROOT_USER
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_ACCESS_KEY_ID'],
        message: 'S3_ACCESS_KEY_ID must not equal MINIO_ROOT_USER.',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse(rawEnv);
}
