import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { parseEnv } from '../env';
import { decisionLogger } from '../lib/decision-event';
import { STATUS_CLASSES } from './catalogue';
import { metricsMiddleware } from './http-middleware';
import { initMetrics } from './registry';

const SERIES_CAP = 3500;
const STATUS = { '2xx': 200, '3xx': 302, '4xx': 400, '5xx': 500 };

// SC-003 / R8: every registered route hit at every status class, decisions past their name cap
describe('api series budget', () => {
  it('stays under the cap with every route and label at its maximum', async () => {
    const registry = initMetrics({ process: 'api' });
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://x',
      API_URL: 'http://localhost:3000',
    });
    const real = createApp({ db: {}, pool: {}, env, mailer: {} } as never);
    const routes = [
      ...new Set(real.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`)),
    ];

    const app = new Hono();
    app.use('*', metricsMiddleware(registry));
    for (const r of routes) {
      const [method, path] = r.split(' ');
      app.on([method], path, (c) => c.body(null, Number(c.req.header('x-status')) as 200));
    }
    for (const r of routes) {
      const [method, path] = r.split(' ');
      const url = path.replace(/:[A-Za-z]+(\{[^}]*\})?/g, 'x').replace(/\*/g, 'x');
      for (const cls of STATUS_CLASSES) {
        await app.request(url, { method, headers: { 'x-status': String(STATUS[cls]) } });
      }
    }

    const log = decisionLogger<Record<string, { outcome: string }>>('series-cap');
    for (let i = 0; i < 250; i++) {
      for (const outcome of ['accepted', 'refused', 'dropped', 'error']) {
        log.record(`event_${i}`, { outcome, requestId: 'r' });
      }
    }

    const lines = (await registry.metrics()).split('\n').filter((l) => l && !l.startsWith('#'));
    const httpSeries = lines.filter((l) => l.startsWith('gobbit_http_requests_total')).length;
    console.log(`routes=${routes.length} series=${lines.length} http_counter=${httpSeries}`);
    expect(httpSeries).toBeGreaterThan(routes.length * 3); // routes really were exercised
    expect(lines.length).toBeLessThanOrEqual(SERIES_CAP);
  });
});
