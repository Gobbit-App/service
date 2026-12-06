import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { createServer } from './server.mjs';

const verifier = 'v'.repeat(50);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const redirect = 'http://app.test/cb';
let base = '';
const server = createServer({
  clientId: 'cid',
  clientSecret: 'sec',
  publicUrl: 'http://public.test',
});

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const authorize = async (fields: Record<string, string>) => {
  const res = await fetch(`${base}/authorize`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: 'cid',
      redirect_uri: redirect,
      state: 'st',
      nonce: 'no',
      code_challenge: challenge,
      action: 'continue',
      ...fields,
    }),
  });
  return new URL(res.headers.get('location')!);
};
const token = (code: string, over: Record<string, string> = {}) =>
  fetch(`${base}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: 'cid',
      client_secret: 'sec',
      redirect_uri: redirect,
      code_verifier: verifier,
      ...over,
    }),
  });
const claims = async (res: Response) =>
  JSON.parse(
    Buffer.from(((await res.json()).id_token as string).split('.')[1], 'base64url').toString(),
  );

describe('fake google', () => {
  it('serves discovery with public authorize and internal token URLs', async () => {
    const d = await (await fetch(`${base}/.well-known/openid-configuration`)).json();
    expect(d.authorization_endpoint).toBe('http://public.test/authorize');
    expect(d.token_endpoint).toBe(`${base}/token`);
    expect(d.issuer).toBe(base);
  });

  it('requires the authorize params and renders the form', async () => {
    expect((await fetch(`${base}/authorize?client_id=cid`)).status).toBe(400);
    const q = new URLSearchParams({
      client_id: 'cid',
      redirect_uri: redirect,
      state: 's',
      nonce: 'n',
      code_challenge: challenge,
    });
    const html = await (await fetch(`${base}/authorize?${q}`)).text();
    expect(html).toContain('name="email"');
    expect(html).toContain('Cancel');
  });

  it('issues a code once and an unsigned id token', async () => {
    const loc = await authorize({ email: 'A@Example.com' });
    expect(loc.searchParams.get('state')).toBe('st');
    const code = loc.searchParams.get('code')!;
    const res = await token(code);
    expect(res.status).toBe(200);
    expect(await claims(res)).toMatchObject({
      iss: base,
      aud: 'cid',
      nonce: 'no',
      email: 'a@example.com',
      email_verified: true,
    });
    expect((await token(code)).status).toBe(400);
  });

  it('rejects a PKCE mismatch and burns the code', async () => {
    const code = (await authorize({ email: 'b@example.com' })).searchParams.get('code')!;
    expect((await token(code, { code_verifier: 'w'.repeat(50) })).status).toBe(400);
    expect((await token(code)).status).toBe(400);
  });

  it('returns access_denied on cancel', async () => {
    const loc = await authorize({ action: 'cancel' });
    expect(loc.searchParams.get('error')).toBe('access_denied');
    expect(loc.searchParams.get('state')).toBe('st');
  });

  it('marks unverified emails', async () => {
    const code = (await authorize({ email: 'c@example.com', unverified: '1' })).searchParams.get(
      'code',
    )!;
    expect((await claims(await token(code))).email_verified).toBe(false);
  });
});
