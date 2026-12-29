import { describe, expect, it } from 'vitest';
import { SAVED_COPY } from './saved-copy';

const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : Object.values(value as object).flatMap(strings);

describe('SAVED_COPY', () => {
  it('has Hebrew text for every entry', () => {
    for (const text of strings(SAVED_COPY.he)) expect(text).toMatch(/[\u0590-\u05FF]/);
  });
});
