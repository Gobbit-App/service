import { describe, expect, it } from 'vitest';
import { hashRecoveryCode, newRecoveryCodes } from './recovery-codes';

describe('recovery codes (D725)', () => {
  it('makes ten different codes of four groups of lower-case base32', () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-z2-7]{4}(-[a-z2-7]{4}){3}$/);
    expect(newRecoveryCodes()).not.toEqual(codes);
  });

  it('hashes to SHA-256 hex, ignoring spaces, dashes and case', () => {
    const hash = hashRecoveryCode('abcd-efgh-ijkl-mnop');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    for (const typed of [
      'abcdefghijklmnop',
      'ABCD-EFGH-IJKL-MNOP',
      ' abcd efgh ijkl mnop ',
      'Abcd - Efgh-ijkl--mnop',
    ]) {
      expect(hashRecoveryCode(typed)).toBe(hash);
    }
    expect(hashRecoveryCode('abcd-efgh-ijkl-mnoq')).not.toBe(hash);
  });
});
