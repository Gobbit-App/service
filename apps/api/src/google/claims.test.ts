import { describe, expect, it } from 'vitest';
import { checkIdToken, codeChallenge, newCodeVerifier } from './claims.js';

const exp = { clientId: 'cid', nonce: 'n1' };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tok = (claims: Record<string, unknown>, header: object = { alg: 'RS256' }) =>
  `${b64(header)}.${b64(claims)}.sig`;
const good = {
  iss: 'https://accounts.google.com',
  aud: 'cid',
  exp: Math.floor(Date.now() / 1000) + 600,
  nonce: 'n1',
  sub: 's1',
  email: 'a@b.co',
  email_verified: true,
};
const bad = { ok: false, reason: 'claims_invalid' };
const unverified = { ok: false, reason: 'unverified' };

describe('checkIdToken', () => {
  it('accepts a valid token', () => {
    expect(checkIdToken(tok(good), exp)).toEqual({ ok: true, sub: 's1', email: 'a@b.co' });
  });
  it('accepts the bare issuer and a configured issuer', () => {
    expect(checkIdToken(tok({ ...good, iss: 'accounts.google.com' }), exp).ok).toBe(true);
    const issuer = 'http://stub';
    expect(checkIdToken(tok({ ...good, iss: issuer }), { ...exp, issuer }).ok).toBe(true);
  });
  it('rejects wrong iss, aud, nonce, expired, missing sub', () => {
    expect(checkIdToken(tok({ ...good, iss: 'https://evil.example' }), exp)).toEqual(bad);
    expect(checkIdToken(tok({ ...good, aud: 'other' }), exp)).toEqual(bad);
    expect(checkIdToken(tok({ ...good, nonce: 'n2' }), exp)).toEqual(bad);
    expect(checkIdToken(tok({ ...good, exp: 1 }), exp)).toEqual(bad);
    expect(checkIdToken(tok({ ...good, sub: undefined }), exp)).toEqual(bad);
  });
  it('rejects unverified, including the string "true"', () => {
    expect(checkIdToken(tok({ ...good, email_verified: false }), exp)).toEqual(unverified);
    expect(checkIdToken(tok({ ...good, email_verified: 'true' }), exp)).toEqual(unverified);
  });
  it('accepts alg:none (signature not checked, D545)', () => {
    expect(checkIdToken(tok(good, { alg: 'none' }), exp).ok).toBe(true);
  });
  it('rejects malformed tokens', () => {
    expect(checkIdToken('garbage', exp)).toEqual(bad);
    expect(checkIdToken('a.!!!.c', exp)).toEqual(bad);
  });
});

describe('PKCE', () => {
  it('matches the RFC 7636 appendix B vector', () => {
    expect(codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
  it('makes verifiers of at least 43 characters', () => {
    expect(newCodeVerifier().length).toBeGreaterThanOrEqual(43);
  });
});
