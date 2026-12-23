import { describe, expect, it } from 'vitest';
import { PASSWORD_MAX, PASSWORD_MIN, PASSWORD_RAW_MAX, passwordLength } from './password';

describe('passwordLength (D650)', () => {
  it('counts an accent typed two ways as one', () => {
    expect(passwordLength('\u00e9')).toBe(1);
    expect(passwordLength('e\u0301')).toBe(1);
  });

  it('counts code points, not UTF-16 units', () => {
    expect(passwordLength('\u{1F600}\u{1F600}')).toBe(2);
  });

  it('counts spaces, leading and trailing too', () => {
    expect(passwordLength('  a b  ')).toBe(7);
  });

  it('bounds the length at 12 and 128', () => {
    expect([PASSWORD_MIN, PASSWORD_MAX, PASSWORD_RAW_MAX]).toEqual([12, 128, 512]);
    const fits = (n: number) => {
      const length = passwordLength('\u{1F600}'.repeat(n));
      return length >= PASSWORD_MIN && length <= PASSWORD_MAX;
    };
    expect([11, 12, 128, 129].map(fits)).toEqual([false, true, true, false]);
  });
});
