import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { parseEnv, type AppEnv } from '../../src/server/config/env.ts';

describe('Foundation API Server Health & Readiness', () => {
  const baseEnv = parseEnv({
    NODE_ENV: 'test',
    PORT: '3000',
  });

  it('returns 200 OK on GET /api/health/live for process liveness only', async () => {
    const app = createApp(baseEnv);
    const response = await request(app).get('/api/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'alive',
      check: 'liveness',
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: 'test',
      registeredCoreModules: 10,
    });
  });

  it('returns 503 not_ready on GET /api/health/ready and GET /api/health when DATABASE_URL is missing', async () => {
    const app = createApp(baseEnv);

    const readyResponse = await request(app).get('/api/health/ready');
    expect(readyResponse.status).toBe(503);
    expect(readyResponse.body.status).toBe('not_ready');
    expect(readyResponse.body.ready).toBe(false);
    expect(readyResponse.body.dependencies.database).toMatchObject({
      required: true,
      configured: false,
      ready: false,
      status: 'not_configured',
    });

    const healthResponse = await request(app).get('/api/health');
    expect(healthResponse.status).toBe(503);
    expect(healthResponse.body.status).toBe('not_ready');
    expect(healthResponse.body.ready).toBe(false);
    expect(healthResponse.body.process).toEqual({ status: 'alive' });
    expect(healthResponse.body.dependencies.database.ready).toBe(false);
  });

  it('does not claim readiness when DATABASE_URL is set without an active connectivity probe', async () => {
    const envWithConfig = parseEnv({
      NODE_ENV: 'test',
      PORT: '3000',
      DATABASE_URL: 'postgresql://app_runtime:local_pass@localhost:5432/iraqi_school_platform',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'isp-documents',
      S3_ACCESS_KEY_ID: 'isp_app_storage',
      S3_SECRET_ACCESS_KEY: 'local_s3_secret',
    });
    const app = createApp(envWithConfig);

    const response = await request(app).get('/api/health/ready');
    expect(response.status).toBe(503);
    expect(response.body.ready).toBe(false);
    expect(response.body.dependencies.database).toMatchObject({
      configured: true,
      ready: false,
      status: 'unverified',
    });
  });

  it('rejects readiness if DATABASE_URL uses the isp_migrator role', async () => {
    const forgedEnv: AppEnv = {
      ...baseEnv,
      DATABASE_URL: 'postgresql://isp_migrator:secret@localhost:5432/iraqi_school_platform',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'isp-documents',
      S3_ACCESS_KEY_ID: 'isp_app_storage',
      S3_SECRET_ACCESS_KEY: 'local_s3_secret',
    };
    const app = createApp(forgedEnv, {
      readinessProbes: {
        database: () => ({ ready: true }),
        storage: () => ({ ready: true }),
      },
    });

    const response = await request(app).get('/api/health/ready');
    expect(response.status).toBe(503);
    expect(response.body.ready).toBe(false);
    expect(response.body.dependencies.database).toMatchObject({
      configured: false,
      ready: false,
      status: 'forbidden_role',
    });
  });

  it('returns 200 ready on /api/health/ready and /api/health only when dependencies are configured and probes succeed', async () => {
    const envWithConfig = parseEnv({
      NODE_ENV: 'test',
      PORT: '3000',
      DATABASE_URL: 'postgresql://app_runtime:local_pass@localhost:5432/iraqi_school_platform',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'isp-documents',
      S3_ACCESS_KEY_ID: 'isp_app_storage',
      S3_SECRET_ACCESS_KEY: 'local_s3_secret',
    });
    const app = createApp(envWithConfig, {
      readinessProbes: {
        database: async () => ({ ready: true }),
        storage: async () => ({ ready: true }),
      },
    });

    const readyResponse = await request(app).get('/api/health/ready');
    expect(readyResponse.status).toBe(200);
    expect(readyResponse.body.status).toBe('ready');
    expect(readyResponse.body.ready).toBe(true);

    const healthResponse = await request(app).get('/api/health');
    expect(healthResponse.status).toBe(200);
    expect(healthResponse.body.status).toBe('ok');
    expect(healthResponse.body.ready).toBe(true);
  });

  it('returns 404 JSON for unknown /api routes', async () => {
    const app = createApp(baseEnv);
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
  });
});
