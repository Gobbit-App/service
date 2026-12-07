import type { MiddlewareHandler } from 'hono';
import { matchedRoutes } from 'hono/route';
import { Counter, Histogram, type Registry } from 'prom-client';

const BUCKETS = [0.025, 0.1, 0.25, 0.5, 1, 2.5];

export function metricsMiddleware(registry: Registry): MiddlewareHandler {
  const requests =
    (registry.getSingleMetric('gobbit_http_requests_total') as Counter<string> | undefined) ??
    new Counter({
      name: 'gobbit_http_requests_total',
      help: 'HTTP requests by route pattern and status class',
      labelNames: ['route', 'status_class'],
      registers: [registry],
    });
  const duration =
    (registry.getSingleMetric('gobbit_http_request_duration_seconds') as
      Histogram<string> | undefined) ??
    new Histogram({
      name: 'gobbit_http_request_duration_seconds',
      help: 'HTTP request duration by route pattern',
      labelNames: ['route'],
      buckets: BUCKETS,
      registers: [registry],
    });

  return async (c, next) => {
    const start = performance.now();
    await next();
    try {
      // use() middleware registers as ALL, so the handler is the last non-ALL entry
      const route = matchedRoutes(c).findLast((r) => r.method !== 'ALL')?.path ?? 'unmatched';
      requests.inc({ route, status_class: `${Math.floor(c.res.status / 100)}xx` });
      duration.observe({ route }, (performance.now() - start) / 1000);
    } catch {
      // metrics must never reach the request
    }
  };
}
