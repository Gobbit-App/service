import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { createAnonRateLimiter } from '../lib/anon-rate-limiter';
import type { AppEnv } from '../types';
import { publicRateLimit } from './public-rate-limit';

describe('publicRateLimit', () => {
  it('records the refusal (then answers) once the per-IP budget is spent', async () => {
    const onRefused = vi.fn();
    const app = new Hono<AppEnv>();
    app.use(
      '*',
      publicRateLimit({
        limiter: createAnonRateLimiter({ limit: 1 }),
        now: () => new Date(0),
        onRefused,
      }),
    );
    app.get('/x', (c) => c.text('ok'));
    app.onError((_e, c) => c.text('limited', 429));

    expect((await app.request('/x')).status).toBe(200);
    expect(onRefused).not.toHaveBeenCalled();
    expect((await app.request('/x')).status).toBe(429);
    expect(onRefused).toHaveBeenCalledOnce();
    expect(onRefused.mock.calls[0]![1]).toBeGreaterThan(0);
  });

  it('records before a custom onLimited answer too', async () => {
    const onRefused = vi.fn();
    const app = new Hono<AppEnv>();
    app.use(
      '*',
      publicRateLimit({
        limiter: createAnonRateLimiter({ limit: 0 }),
        now: () => new Date(0),
        onRefused,
        onLimited: (c) => c.text('page', 429),
      }),
    );
    app.get('/x', (c) => c.text('ok'));
    expect((await app.request('/x')).status).toBe(429);
    expect(onRefused).toHaveBeenCalledOnce();
  });
});
