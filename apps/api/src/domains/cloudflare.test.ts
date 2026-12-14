import { describe, expect, it, vi } from 'vitest';
import { createCloudflareClient } from './cloudflare.js';

const env = {
  CLOUDFLARE_API_TOKEN: 'tok',
  CLOUDFLARE_ZONE_ID: 'zone1',
  CLOUDFLARE_API_URL: 'https://cf.test/client/v4',
};
const host = {
  id: 'h1',
  hostname: 'a.example.com',
  status: 'pending',
  ssl: { status: 'pending_validation' },
};
const envelope = (result: unknown, success = true) =>
  new Response(JSON.stringify({ success, errors: [], messages: [], result }), { status: 200 });

function setup(respond: () => Response | Promise<Response>) {
  const fetch = vi.fn(async () => respond());
  const client = createCloudflareClient({
    env,
    fetch: fetch as unknown as typeof globalThis.fetch,
  })!;
  return { fetch, client };
}

describe('createCloudflareClient', () => {
  it('is null without token or zone', () => {
    expect(createCloudflareClient({ env: { ...env, CLOUDFLARE_API_TOKEN: undefined } })).toBeNull();
    expect(createCloudflareClient({ env: { ...env, CLOUDFLARE_ZONE_ID: undefined } })).toBeNull();
  });

  it('sends bearer, zone path, method and a timeout signal for each call', async () => {
    const { fetch, client } = setup(() => envelope(host));
    await client.create('a.example.com');
    await client.get('h1');
    await client.patch('h1');
    await client.delete('h1');
    await client.list('a.example.com');
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([u, i]) => `${i.method} ${u}`)).toEqual([
      'POST https://cf.test/client/v4/zones/zone1/custom_hostnames',
      'GET https://cf.test/client/v4/zones/zone1/custom_hostnames/h1',
      'PATCH https://cf.test/client/v4/zones/zone1/custom_hostnames/h1',
      'DELETE https://cf.test/client/v4/zones/zone1/custom_hostnames/h1',
      'GET https://cf.test/client/v4/zones/zone1/custom_hostnames?hostname=a.example.com',
    ]);
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
    expect(JSON.parse(calls[0]![1].body as string)).toEqual({
      hostname: 'a.example.com',
      ssl: { method: 'http', type: 'dv' },
    });
  });

  it('maps results', async () => {
    const { client } = setup(() => envelope(host));
    expect(await client.get('h1')).toEqual({
      ok: true,
      value: {
        id: 'h1',
        hostname: 'a.example.com',
        status: 'pending',
        sslStatus: 'pending_validation',
      },
    });
  });

  it('getFallbackOrigin returns the hostname', async () => {
    const { fetch, client } = setup(() =>
      envelope({ origin: 'fallback.gobbit.test', status: 'active' }),
    );
    expect(await client.getFallbackOrigin()).toEqual({ ok: true, value: 'fallback.gobbit.test' });
    expect((fetch.mock.calls as unknown as string[][])[0]![0]).toBe(
      'https://cf.test/client/v4/zones/zone1/custom_hostnames/fallback_origin',
    );
  });

  it.each([
    ['non-2xx', () => new Response('{}', { status: 503 })],
    ['success false', () => envelope(null, false)],
    ['network error', () => Promise.reject(new Error('down'))],
    ['malformed body', () => envelope({ nope: 1 })],
  ])('maps %s to provider_error without retrying', async (_n, respond) => {
    const { fetch, client } = setup(respond);
    expect(await client.get('h1')).toEqual({ ok: false, error: 'provider_error' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('maps a 404 to not_found', async () => {
    const { client } = setup(() => new Response('{}', { status: 404 }));
    expect(await client.get('h1')).toEqual({ ok: false, error: 'not_found' });
  });
});
