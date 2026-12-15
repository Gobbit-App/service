import { describe, expect, it } from 'vitest';
import { CARD_COPY } from './card-copy';

const sample = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'function') return [];
  const args = ['x', 2, 3];
  const call = value as (...a: unknown[]) => string;
  return [call(...args), call(...args.slice(0, 1)), call(1, 1)];
};

describe('CARD_COPY', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(CARD_COPY.he)).toEqual(Object.keys(CARD_COPY.en));
  });

  it('has non-empty English and Hebrew strings with a Hebrew letter', () => {
    for (const value of Object.values(CARD_COPY.en)) {
      for (const text of sample(value)) expect(text.length).toBeGreaterThan(0);
    }
    for (const value of Object.values(CARD_COPY.he)) {
      for (const text of sample(value)) expect(text).toMatch(/[א-ת]/);
    }
  });
});
