import { createHash } from 'node:crypto';
import { generateToken } from '../lib/tokens.js';

export const newState = (): string => generateToken();
export const newNonce = (): string => generateToken();
// 32 bytes -> 43 base64url chars, the RFC 7636 minimum length
export const newCodeVerifier = (): string => generateToken(32);

export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export type ClaimsResult =
  { ok: true; sub: string; email: string } | { ok: false; reason: 'claims_invalid' | 'unverified' };

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Payload checks only: the token comes straight from the token endpoint over TLS (D545). */
export function checkIdToken(
  idToken: string,
  expected: { clientId: string; nonce: string; issuer?: string; now?: number },
): ClaimsResult {
  const invalid = { ok: false, reason: 'claims_invalid' } as const;
  const part = idToken.split('.')[1];
  if (!part) return invalid;
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return invalid;
  }
  if (!c || typeof c !== 'object') return invalid;

  const issuers = expected.issuer ? [...GOOGLE_ISSUERS, expected.issuer] : GOOGLE_ISSUERS;
  const nowSec = (expected.now ?? Date.now()) / 1000;
  const aud =
    c.aud === expected.clientId || (Array.isArray(c.aud) && c.aud.includes(expected.clientId));
  if (
    typeof c.iss !== 'string' ||
    !issuers.includes(c.iss) ||
    !aud ||
    typeof c.exp !== 'number' ||
    c.exp <= nowSec ||
    c.nonce !== expected.nonce ||
    typeof c.sub !== 'string' ||
    !c.sub ||
    typeof c.email !== 'string' ||
    !c.email
  ) {
    return invalid;
  }
  if (c.email_verified !== true) return { ok: false, reason: 'unverified' };
  return { ok: true, sub: c.sub, email: c.email };
}
