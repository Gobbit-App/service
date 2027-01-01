import { describe, expect, it } from 'vitest';
import { base32, checkTotp, totpCode } from './totp';

// The SHA-1 key and times of RFC 6238 appendix B; six digits are the last six of its eight.
const KEY = Buffer.from('12345678901234567890', 'ascii');
const VECTORS: [seconds: number, code: string][] = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
];

const STEP = 37037037; // the step of 1111111111 s
const NOW = 1111111111 * 1000;

describe('totp (D722)', () => {
  it.each(VECTORS)('matches the RFC 6238 vector at %i s', (seconds, code) => {
    expect(totpCode(KEY, Math.floor(seconds / 30))).toBe(code);
    expect(checkTotp(KEY, code, null, seconds * 1000)).toEqual({
      ok: true,
      step: Math.floor(seconds / 30),
    });
  });

  it.each([-1, 0, 1])('accepts the code %i steps from now', (offset) => {
    expect(checkTotp(KEY, totpCode(KEY, STEP + offset), null, NOW)).toEqual({
      ok: true,
      step: STEP + offset,
    });
  });

  it.each([-2, 2])('refuses the code %i steps from now', (offset) => {
    expect(checkTotp(KEY, totpCode(KEY, STEP + offset), null, NOW)).toEqual({
      ok: false,
      reason: 'wrong_code',
    });
  });

  it.each(['', '12345', '0504710', 'abcdef'])('refuses the malformed code "%s"', (code) => {
    expect(checkTotp(KEY, code, null, NOW)).toEqual({ ok: false, reason: 'wrong_code' });
  });

  it('refuses a step that is not greater than the last one', () => {
    const replayed = { ok: false, reason: 'replayed' };
    expect(checkTotp(KEY, totpCode(KEY, STEP), STEP, NOW)).toEqual(replayed);
    expect(checkTotp(KEY, totpCode(KEY, STEP - 1), STEP, NOW)).toEqual(replayed);
    expect(checkTotp(KEY, totpCode(KEY, STEP + 1), STEP, NOW)).toEqual({
      ok: true,
      step: STEP + 1,
    });
  });

  it('writes the key in base32 for the authenticator app', () => {
    expect(base32(KEY)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });
});
