import { createServer, type Server } from 'node:http';
import type { Registry } from 'prom-client';
import { childLogger } from '../lib/logger';

const log = childLogger('metrics');

export type MetricsServer = { close: () => Promise<void> };

export function startMetricsServer(
  env: { METRICS_PORT?: number },
  registry: Registry,
): MetricsServer | undefined {
  if (!env.METRICS_PORT) return undefined;
  const server: Server = createServer(async (req, res) => {
    if (req.method !== 'GET' || req.url?.split('?')[0] !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await registry.metrics();
      res.writeHead(200, { 'content-type': registry.contentType }).end(body);
    } catch (err) {
      log.error({ err }, 'metrics scrape failed');
      res.writeHead(500).end();
    }
  });
  let listening = false;
  server.on('error', (err) =>
    log.error({ err, port: env.METRICS_PORT }, 'metrics listener failed'),
  );
  server.listen(env.METRICS_PORT, () => {
    listening = true;
  });
  return {
    close: () =>
      new Promise<void>((resolve) => {
        if (!listening) return resolve();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
