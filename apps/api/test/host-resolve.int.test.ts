import { describe, expect, it } from 'vitest';
import { initMetrics } from '../src/metrics/registry';
import { setupApiTest } from './helpers';

const MAIN = 'app.test';

describe('host gate (062, D597)', () => {
  const registry = initMetrics({ process: 'api' });
  const ctx = setupApiTest({ env: { APP_URL: `http://${MAIN}` } });

  const get = (path: string, headers: Record<string, string>) => ctx.app.request(path, { headers });
  const misdirected = async () =>
    Number(
      (await registry.getSingleMetricAsString('gobbit_misdirected_requests_total'))
        .split('\n')
        .find((l) => l.startsWith('gobbit_misdirected_requests_total '))
        ?.split(' ')[1] ?? 0,
    );

  it.each([MAIN, `${MAIN}:443`, MAIN.toUpperCase(), `${MAIN}.`])(
    'serves %s as today',
    async (host) => {
      expect((await get('/openapi.json', { host })).status).toBe(200);
    },
  );

  it.each([
    `x.${MAIN}`,
    `${MAIN}.evil.test`,
    `${MAIN}:443x`,
    `${MAIN} evil`,
    '203.0.113.7',
    '[::1]',
    '',
  ])('answers 421 for %j and counts it', async (host) => {
    const before = await misdirected();
    const res = await get('/openapi.json', { host });
    expect(res.status).toBe(421);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(await misdirected()).toBe(before + 1);
  });

  it('ignores X-Forwarded-Host', async () => {
    const res = await get('/openapi.json', { host: 'evil.example', 'x-forwarded-host': MAIN });
    expect(res.status).toBe(421);
  });

  it('echoes a hostile Host nowhere', async () => {
    const res = await get('/openapi.json', { host: 'evil.example' });
    const seen = (await res.text()) + [...res.headers.values()].join('\n');
    expect(seen).not.toContain('evil.example');
  });

  it('answers /health on any host', async () => {
    expect((await get('/health', { host: 'evil.example' })).status).toBe(200);
  });
});
