import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Registry } from 'prom-client';
import { startMetricsServer, type MetricsServer } from './server';

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

const until = async (fn: () => Promise<boolean>) => {
  for (let i = 0; i < 50; i++) {
    if (await fn().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 20));
  }
};

let handle: MetricsServer | undefined;
afterEach(async () => {
  await handle?.close();
  handle = undefined;
});

describe('startMetricsServer', () => {
  it('serves GET /metrics and 404s everything else', async () => {
    const port = await freePort();
    handle = startMetricsServer({ METRICS_PORT: port }, new Registry());
    const url = `http://127.0.0.1:${port}`;
    await until(async () => (await fetch(`${url}/metrics`)).ok);
    const ok = await fetch(`${url}/metrics`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('text/plain');
    expect((await fetch(`${url}/metrics`, { method: 'POST' })).status).toBe(404);
    expect((await fetch(`${url}/`)).status).toBe(404);
    expect((await fetch(`${url}/api/metrics`)).status).toBe(404);
  });

  it('opens nothing when the port is unset', () => {
    expect(startMetricsServer({}, new Registry())).toBeUndefined();
  });

  it('logs a bind error instead of throwing', async () => {
    const blocker = createServer();
    await new Promise<void>((r) => blocker.listen(0, r));
    const { port } = blocker.address() as { port: number };
    try {
      handle = startMetricsServer({ METRICS_PORT: port }, new Registry());
      await new Promise((r) => setTimeout(r, 100));
      await expect(handle!.close()).resolves.toBeUndefined();
    } finally {
      blocker.close();
    }
  });
});
