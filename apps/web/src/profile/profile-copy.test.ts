import { describe, expect, it } from 'vitest';
import { PROFILE_COPY } from './profile-copy';

/** Every string in the copy object; functions are called with numbers that hit each plural form. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [1, 2, 5].flatMap((n) => strings(value(n)));
  return Object.values(value as object).flatMap(strings);
}

describe('profile copy', () => {
  it('has non-empty Hebrew for every entry', () => {
    for (const text of strings(PROFILE_COPY.he)) expect(text).toMatch(/[א-ת]/);
  });
});
