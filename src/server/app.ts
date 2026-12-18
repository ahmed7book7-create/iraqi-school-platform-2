import express, { type Express, type Request, type Response } from 'express';
import { CORE_MODULES } from './modules/registry.ts';
import type { AppEnv } from './config/env.ts';

export function createApp(env: AppEnv): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: env.NODE_ENV,
      registeredCoreModules: CORE_MODULES.length,
      databaseConfigured: Boolean(env.DATABASE_URL),
      storageConfigured: Boolean(env.S3_ENDPOINT),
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
