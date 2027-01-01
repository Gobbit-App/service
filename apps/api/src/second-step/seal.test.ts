import { describe, expect, it } from 'vitest';
import { openSealed, seal } from './seal';

const SERVER_KEY = 'a'.repeat(32);
const USER = '00000000-0000-4000-8000-000000000001';
const PLAIN = Buffer.from('12345678901234567890', 'ascii');

describe('seal (D723)', () => {
  it('round trips, with a new nonce each time', () => {
    const sealed = seal(PLAIN, USER, SERVER_KEY);
    expect(openSealed(sealed, USER, SERVER_KEY)).toEqual(PLAIN);
    expect(seal(PLAIN, USER, SERVER_KEY)).not.toBe(sealed);
    // 12-byte nonce, 16-byte tag, then the ciphertext
    expect(Buffer.from(sealed, 'base64')).toHaveLength(12 + 16 + PLAIN.length);
    expect(Buffer.from(sealed, 'base64').includes(PLAIN)).toBe(false);
  });

  it('does not open for another user or with another key', () => {
    const sealed = seal(PLAIN, USER, SERVER_KEY);
    const other = '00000000-0000-4000-8000-000000000002';
    expect(openSealed(sealed, other, SERVER_KEY)).toBeNull();
    expect(openSealed(sealed, USER, 'b'.repeat(32))).toBeNull();
  });

  it.each([
    ['nonce', 0],
    ['tag', 12],
    ['ciphertext', 28],
  ])('does not open with a changed byte in the %s', (_part, at) => {
    const bytes = Buffer.from(seal(PLAIN, USER, SERVER_KEY), 'base64');
    bytes.writeUInt8(bytes.readUInt8(at) ^ 1, at);
    expect(openSealed(bytes.toString('base64'), USER, SERVER_KEY)).toBeNull();
  });

  it('does not open a value cut short', () => {
    const bytes = Buffer.from(seal(PLAIN, USER, SERVER_KEY), 'base64');
    for (const length of [0, 12, 20, bytes.length - 1]) {
      expect(openSealed(bytes.subarray(0, length).toString('base64'), USER, SERVER_KEY)).toBeNull();
    }
  });
});
