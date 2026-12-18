import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { parseEnv } from '../../src/server/config/env.ts';

describe('Foundation API Server', () => {
  const testEnv = parseEnv({
    NODE_ENV: 'test',
    PORT: '3000',
  });
  const app = createApp(testEnv);

  it('returns 200 OK and baseline architecture metadata on GET /api/health', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      service: 'iraqi-school-platform',
      architecture: 'modular-monolith',
      environment: 'test',
      registeredCoreModules: 10,
      databaseConfigured: false,
      storageConfigured: false,
    });
  });

  it('returns 404 JSON for unknown /api routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
  });
});
