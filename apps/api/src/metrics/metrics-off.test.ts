import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../env';

vi.mock('./http-middleware', () => ({
  metricsMiddleware: vi.fn(() => async (_c: unknown, next: () => Promise<void>) => next()),
}));

// FR-012: with metrics off the app mounts nothing and answers as before (initMetrics is never called in this file)
describe('metrics off', () => {
  it('mounts no metrics middleware and records no gobbit_http series', async () => {
    const { createApp } = await import('../app');
    const { metricsMiddleware } = await import('./http-middleware');
    const { getMetrics } = await import('./registry');
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://x',
      API_URL: 'http://localhost:3000',
    });
    const app = createApp({ db: {}, pool: {}, env, mailer: {} } as never);

    const res = await app.request('/openapi.json', { headers: { host: 'localhost:3000' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty('paths');

    expect(getMetrics()).toBeUndefined();
    expect(metricsMiddleware).not.toHaveBeenCalled();
  }, 30_000);
});
