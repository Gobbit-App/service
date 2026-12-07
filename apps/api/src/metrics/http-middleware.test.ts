import { Hono } from 'hono';
import { Registry } from 'prom-client';
import { beforeEach, describe, expect, it } from 'vitest';
import { bodyLimits } from '../middleware/body-limit.js';
import { metricsMiddleware } from './http-middleware.js';

let registry: Registry;
let app: Hono;

const sample = async (name: string, labels: Record<string, string>) => {
  // histogram series (`_count`, `_bucket`) live under the base metric name
  const hit = (await registry.getMetricsAsJSON())
    .filter((m) => name === m.name || name.startsWith(`${m.name}_`))
    .flatMap((m) => m.values)
    .find(
      (v) =>
        ((v as { metricName?: string }).metricName ?? name) === name &&
        Object.entries(labels).every(([k, val]) => v.labels[k] === val),
    );
  return hit?.value ?? 0;
};
const count = (route: string, status_class: string) =>
  sample('gobbit_http_requests_total', { route, status_class });

beforeEach(() => {
  registry = new Registry();
  app = new Hono();
  app.use('*', metricsMiddleware(registry));
  // stands in for csrf: a refusal that short-circuits before any route
  app.use('/blocked/*', async (c, next) =>
    c.req.header('x-block') ? c.json({ error: 'csrf' }, 403) : next(),
  );
  app.use('*', bodyLimits());
  app.get('/items/:id', (c) => c.text(c.req.param('id')));
  app.post('/items', (c) => c.text('ok'));
  app.post('/blocked/x', (c) => c.text('ok'));
  app.get('/boom', () => {
    throw new Error('boom');
  });
  app.onError((_e, c) => c.text('err', 500));
});

describe('metricsMiddleware', () => {
  it('counts a path with an id under its pattern', async () => {
    await app.request('/items/abc');
    await app.request('/items/def');
    expect(await count('/items/:id', '2xx')).toBe(2);
    expect(await registry.metrics()).not.toContain('/items/abc');
  });

  it('observes latency per route with the contract buckets', async () => {
    await app.request('/items/abc');
    expect(
      await sample('gobbit_http_request_duration_seconds_count', { route: '/items/:id' }),
    ).toBe(1);
    const text = await registry.metrics();
    expect(text).toContain('le="0.025"');
    expect(text).toContain('le="2.5"');
  });

  it('counts an unknown path under unmatched', async () => {
    const res = await app.request('/nope/123');
    expect(res.status).toBe(404);
    expect(await count('unmatched', '4xx')).toBe(1);
    expect(await registry.metrics()).not.toContain('/nope');
  });

  it('counts 5xx by class', async () => {
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    expect(await count('/boom', '5xx')).toBe(1);
  });

  it('counts a 403 refusal from a later middleware', async () => {
    const res = await app.request('/blocked/x', { method: 'POST', headers: { 'x-block': '1' } });
    expect(res.status).toBe(403);
    expect(await sample('gobbit_http_requests_total', { status_class: '4xx' })).toBe(1);
  });

  it('counts a 413 from bodyLimits', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024);
    const res = await app.request('/items', {
      method: 'POST',
      headers: { 'content-length': String(big.length) },
      body: big,
    });
    expect(res.status).toBe(413);
    expect(await sample('gobbit_http_requests_total', { status_class: '4xx' })).toBe(1);
  });

  it('never fails the request when recording throws', async () => {
    const broken = new Registry();
    const mw = metricsMiddleware(broken);
    for (const metric of broken.getMetricsAsArray()) {
      Object.assign(metric, {
        inc: () => {
          throw new Error('inc failed');
        },
        observe: () => {
          throw new Error('observe failed');
        },
        labels: () => {
          throw new Error('labels failed');
        },
      });
    }
    const a = new Hono();
    a.use('*', mw);
    a.get('/ok', (c) => c.text('fine'));
    const res = await a.request('/ok');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('fine');
  });
});
