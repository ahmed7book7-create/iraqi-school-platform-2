import express, { type Express, type Request, type Response } from 'express';
import { CORE_MODULES } from './modules/registry.ts';
import { extractDatabaseUsername, isValidUrlString, type AppEnv } from './config/env.ts';

export interface DependencyCheckResult {
  ready: boolean;
  detail?: string;
}

export interface ReadinessProbes {
  database?: () => Promise<DependencyCheckResult> | DependencyCheckResult;
  storage?: () => Promise<DependencyCheckResult> | DependencyCheckResult;
}

export interface CreateAppOptions {
  readinessProbes?: ReadinessProbes;
}

interface DependencyStatusReport {
  required: true;
  configured: boolean;
  ready: boolean;
  status:
    | 'ready'
    | 'not_configured'
    | 'invalid_configuration'
    | 'forbidden_role'
    | 'forbidden_root_account'
    | 'unverified'
    | 'unavailable';
  detail?: string;
}

async function evaluateDatabaseReadiness(
  env: AppEnv,
  probe?: ReadinessProbes['database'],
): Promise<DependencyStatusReport> {
  if (!env.DATABASE_URL) {
    return {
      required: true,
      configured: false,
      ready: false,
      status: 'not_configured',
      detail: 'DATABASE_URL is not configured.',
    };
  }

  if (!isValidUrlString(env.DATABASE_URL)) {
    return {
      required: true,
      configured: false,
      ready: false,
      status: 'invalid_configuration',
      detail: 'DATABASE_URL is not a valid connection URI.',
    };
  }

  const dbUser = extractDatabaseUsername(env.DATABASE_URL);
  const migratorUser = env.POSTGRES_MIGRATOR_USER ?? 'isp_migrator';
  if (dbUser === 'isp_migrator' || dbUser === migratorUser) {
    return {
      required: true,
      configured: false,
      ready: false,
      status: 'forbidden_role',
      detail: 'DATABASE_URL must not use the migrator account (isp_migrator).',
    };
  }

  if (!probe) {
    return {
      required: true,
      configured: true,
      ready: false,
      status: 'unverified',
      detail: 'Runtime database connectivity probe is not initialized yet (Batch 0.2).',
    };
  }

  try {
    const result = await probe();
    return {
      required: true,
      configured: true,
      ready: result.ready,
      status: result.ready ? 'ready' : 'unavailable',
      ...(result.detail ? { detail: result.detail } : {}),
    };
  } catch {
    return {
      required: true,
      configured: true,
      ready: false,
      status: 'unavailable',
      detail: 'Database readiness check failed.',
    };
  }
}

async function evaluateStorageReadiness(
  env: AppEnv,
  probe?: ReadinessProbes['storage'],
): Promise<DependencyStatusReport> {
  const configured = Boolean(
    env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY,
  );
  if (!configured) {
    return {
      required: true,
      configured: false,
      ready: false,
      status: 'not_configured',
      detail: 'Object storage credentials or endpoint are not configured.',
    };
  }

  if (env.MINIO_ROOT_USER && env.S3_ACCESS_KEY_ID === env.MINIO_ROOT_USER) {
    return {
      required: true,
      configured: false,
      ready: false,
      status: 'forbidden_root_account',
      detail: 'S3_ACCESS_KEY_ID must not equal MINIO_ROOT_USER.',
    };
  }

  if (!probe) {
    return {
      required: true,
      configured: true,
      ready: false,
      status: 'unverified',
      detail: 'Object storage connectivity probe is not initialized yet (Batch 0.2).',
    };
  }

  try {
    const result = await probe();
    return {
      required: true,
      configured: true,
      ready: result.ready,
      status: result.ready ? 'ready' : 'unavailable',
      ...(result.detail ? { detail: result.detail } : {}),
    };
  } catch {
    return {
      required: true,
      configured: true,
      ready: false,
      status: 'unavailable',
      detail: 'Object storage readiness check failed.',
    };
  }
}

export function createApp(env: AppEnv, options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const getReadinessReport = async () => {
    const [database, storage] = await Promise.all([
      evaluateDatabaseReadiness(env, options.readinessProbes?.database),
      evaluateStorageReadiness(env, options.readinessProbes?.storage),
    ]);
    const ready = database.ready && storage.ready;
    return { ready, database, storage };
  };

  // Process liveness only: confirms the HTTP server process is running,
  // without claiming database or external storage readiness.
  app.get('/api/health/live', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'alive',
      check: 'liveness',
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: env.NODE_ENV,
      registeredCoreModules: CORE_MODULES.length,
    });
  });

  // Dependency readiness: fails with 503 whenever required dependencies (such as DATABASE_URL)
  // are missing, misconfigured, or not verified.
  app.get('/api/health/ready', async (_req: Request, res: Response) => {
    const { ready, database, storage } = await getReadinessReport();
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      check: 'readiness',
      ready,
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: env.NODE_ENV,
      dependencies: {
        database,
        storage,
      },
    });
  });

  // Combined health summary: never reports `ok` / HTTP 200 unless readiness checks pass.
  app.get('/api/health', async (_req: Request, res: Response) => {
    const { ready, database, storage } = await getReadinessReport();
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'not_ready',
      ready,
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: env.NODE_ENV,
      registeredCoreModules: CORE_MODULES.length,
      process: {
        status: 'alive',
      },
      endpoints: {
        live: '/api/health/live',
        ready: '/api/health/ready',
      },
      dependencies: {
        database,
        storage,
      },
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: 'API endpoint not found.',
    });
  });

  return app;
}
