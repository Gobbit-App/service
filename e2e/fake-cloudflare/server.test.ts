import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { createServer } from './server.mjs';

const server = createServer({ fallbackOrigin: 'fb.test' });
let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/zones/z1/custom_hostnames`;
});
afterAll(() => server.close());

const call = async (method: string, path = '', body?: unknown, root = base) => {
  const res = await fetch(root + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
};
const control = (hostname: string, body: unknown) =>
  call('POST', `/__control/custom_hostnames/${hostname}`, body, base.replace(/\/zones.*/, ''));

describe('fake cloudflare', () => {
  it('creates pending, activates on next GET, lists by hostname, deletes', async () => {
    const created = await call('POST', '', { hostname: 'a.test' });
    expect(created.json).toMatchObject({
      success: true,
      errors: [],
      result: { hostname: 'a.test', status: 'pending' },
    });
    const id = created.json.result.id;
    expect((await call('POST', '', { hostname: 'a.test' })).status).toBe(409);
    expect((await call('GET', '?hostname=a.test')).json.result).toHaveLength(1);
    expect((await call('GET', `/${id}`)).json.result).toMatchObject({
      status: 'active',
      ssl: { status: 'active' },
    });
    expect((await call('DELETE', `/${id}`)).json.success).toBe(true);
    expect((await call('GET', `/${id}`)).status).toBe(404);
    expect((await call('GET', '?hostname=a.test')).json.result).toEqual([]);
    const again = await call('POST', '', { hostname: 'a.test' });
    expect(again.json.result.id).not.toBe(id);
  });

  it('control pins status and injects failures', async () => {
    const id = (await call('POST', '', { hostname: 'b.test' })).json.result.id;
    await control('b.test', { status: 'moved', sslStatus: 'pending_validation' });
    expect((await call('GET', `/${id}`)).json.result).toMatchObject({
      status: 'moved',
      ssl: { status: 'pending_validation' },
    });
    await control('b.test', { fail: 503 });
    const down = await call('GET', `/${id}`);
    expect(down).toMatchObject({ status: 503, json: { success: false } });
    await control('b.test', { fail: 404 });
    expect((await call('GET', `/${id}`)).status).toBe(404);
  });

  it('serves the fallback origin and patches', async () => {
    expect((await call('GET', '/fallback_origin')).json.result).toEqual({
      origin: 'fb.test',
      status: 'active',
    });
    const id = (await call('POST', '', { hostname: 'c.test' })).json.result.id;
    expect(
      (await call('PATCH', `/${id}`, { ssl: { status: 'active' } })).json.result.ssl.status,
    ).toBe('active');
  });
});
