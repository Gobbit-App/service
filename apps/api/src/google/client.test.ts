import { describe, expect, it, vi } from 'vitest';
import { createGoogleClient } from './client.js';

const env = {
  API_URL: 'https://api.example.com',
  GOOGLE_ISSUER_URL: 'https://issuer.test',
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'sec',
};
const disco = {
  authorization_endpoint: 'https://issuer.test/authorize',
  token_endpoint: 'https://issuer.test/token',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function setup(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    handler(String(url), init),
  );
  let t = 1_000;
  const client = createGoogleClient({
    env,
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => t,
  });
  return { client, fetch, advance: (ms: number) => (t += ms) };
}

const p = { state: 's', nonce: 'n', challenge: 'c' };
const DAY = 24 * 3600_000;

describe('google client', () => {
  it('builds the exact authorize URL without login_hint', async () => {
    const { client } = setup(() => json(disco));
    const u = new URL(await client.authorizeUrl(p));
    expect(u.origin + u.pathname).toBe(disco.authorization_endpoint);
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: 'cid',
      redirect_uri: 'https://api.example.com/auth/google/callback',
      response_type: 'code',
      scope: 'openid email',
      state: 's',
      nonce: 'n',
      code_challenge: 'c',
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    expect(u.searchParams.has('login_hint')).toBe(false);
  });

  it('caches discovery for a day, then refetches', async () => {
    const { client, fetch, advance } = setup(() => json(disco));
    await client.authorizeUrl(p);
    advance(DAY - 1);
    await client.authorizeUrl(p);
    expect(fetch).toHaveBeenCalledTimes(1);
    advance(2);
    await client.authorizeUrl(p);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0]![0]).toBe('https://issuer.test/.well-known/openid-configuration');
  });

  it('fails when discovery fails, with no stale copy kept', async () => {
    let ok = false;
    const { client, advance } = setup(() => (ok ? json(disco) : json({}, 500)));
    await expect(client.authorizeUrl(p)).rejects.toThrow(/discovery/);
    ok = true;
    await client.authorizeUrl(p);
    ok = false;
    advance(DAY + 1);
    await expect(client.authorizeUrl(p)).rejects.toThrow(/discovery/);
  });

  it('posts the code exchange and returns only the id token', async () => {
    const { client, fetch } = setup((url) =>
      url.endsWith('/token') ? json({ id_token: 'a.b.c', access_token: 'x' }) : json(disco),
    );
    await expect(client.exchangeCode({ code: 'k', verifier: 'v' })).resolves.toBe('a.b.c');
    const init = fetch.mock.calls[1]![1]!;
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code',
      code: 'k',
      redirect_uri: 'https://api.example.com/auth/google/callback',
      client_id: 'cid',
      client_secret: 'sec',
      code_verifier: 'v',
    });
  });

  it('rejects a non-200 token response', async () => {
    const { client } = setup((url) => (url.endsWith('/token') ? json({}, 400) : json(disco)));
    await expect(client.exchangeCode({ code: 'k', verifier: 'v' })).rejects.toThrow(/400/);
  });

  it.each([
    [
      'a known error code',
      json({ error: 'invalid_grant' }, 400),
      'google token exchange failed: 400 invalid_grant',
    ],
    ['an unexpected shape', json({ error: { a: 1 } }, 400), 'google token exchange failed: 400'],
    [
      'an odd error string',
      json({ error: 'Bad Grant!' }, 400),
      'google token exchange failed: 400',
    ],
    [
      'a long error string',
      json({ error: 'a'.repeat(61) }, 400),
      'google token exchange failed: 400',
    ],
    [
      'a non-JSON body',
      new Response('<html>nope</html>', { status: 502 }),
      'google token exchange failed: 502',
    ],
  ])('reports only a sanitised reason for %s', async (_n, res, message) => {
    const { client } = setup((url) => (url.endsWith('/token') ? res : json(disco)));
    await expect(client.exchangeCode({ code: 'k', verifier: 'v' })).rejects.toThrow(
      new RegExp(`^${message}$`),
    );
  });

  it('rejects a response without an id_token', async () => {
    const { client } = setup((url) => (url.endsWith('/token') ? json({}) : json(disco)));
    await expect(client.exchangeCode({ code: 'k', verifier: 'v' })).rejects.toThrow(/id_token/);
  });

  it('fails when the token call times out', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { client } = setup((url, init) =>
      url.endsWith('/token') ? Promise.reject(init!.signal!.reason) : json(disco),
    );
    timeout.mockReturnValueOnce(AbortSignal.timeout(10_000)); // discovery
    timeout.mockReturnValueOnce(AbortSignal.abort(new DOMException('t', 'TimeoutError')));
    await expect(client.exchangeCode({ code: 'k', verifier: 'v' })).rejects.toThrow();
    expect(timeout).toHaveBeenCalledWith(10_000);
    timeout.mockRestore();
  });
});
