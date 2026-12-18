import { describe, expect, it } from 'vitest';
import { CORE_MODULES } from '../../src/server/modules/registry.ts';
import { parseEnv } from '../../src/server/config/env.ts';

describe('Architecture v1.2 Foundation Invariants', () => {
  it('registers exactly the 10 approved core modules with unique ids and order', () => {
    expect(CORE_MODULES).toHaveLength(10);

    const ids = new Set(CORE_MODULES.map((m) => m.id));
    const orders = CORE_MODULES.map((m) => m.order);

    expect(ids.size).toBe(10);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ids.has('parent-portal' as never)).toBe(false);
  });

  it('parses valid environment variables including empty optional strings and rejects invalid ports', () => {
    const valid = parseEnv({
      NODE_ENV: 'development',
      PORT: '3000',
      DATABASE_URL: '',
      MIGRATION_DATABASE_URL: 'postgresql://isp_migrator:pass@localhost:5432/iraqi_school_platform',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'isp-documents',
      S3_ACCESS_KEY_ID: 'isp_app_storage',
      S3_SECRET_ACCESS_KEY: 'local_secret_123',
      S3_FORCE_PATH_STYLE: 'true',
    });

    expect(valid.PORT).toBe(3000);
    expect(valid.DATABASE_URL).toBeUndefined();
    expect(valid.S3_BUCKET).toBe('isp-documents');
    expect(valid.S3_FORCE_PATH_STYLE).toBe(true);

    expect(() =>
      parseEnv({
        PORT: '99999',
      }),
    ).toThrow();
  });

  it('rejects isp_migrator in runtime DATABASE_URL and rejects S3_ACCESS_KEY_ID matching MINIO_ROOT_USER', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://isp_migrator:pass@localhost:5432/iraqi_school_platform',
      }),
    ).toThrow();

    expect(() =>
      parseEnv({
        MINIO_ROOT_USER: 'minio_admin',
        S3_ACCESS_KEY_ID: 'minio_admin',
      }),
    ).toThrow();
  });
});
