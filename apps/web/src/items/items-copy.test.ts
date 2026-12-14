import { describe, expect, it } from 'vitest';
import { ITEMS_COPY } from './items-copy';

const strings = (v: unknown): string[] =>
  typeof v === 'string'
    ? [v]
    : typeof v === 'function'
      ? [String(v(2, 'x'))]
      : Object.values(v as object).flatMap(strings);

describe('ITEMS_COPY', () => {
  it('has Hebrew text for every entry', () => {
    for (const s of strings(ITEMS_COPY.he)) expect(s).toMatch(/[֐-׿]/);
  });
});
