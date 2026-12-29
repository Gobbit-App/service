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

  it('builds the card age sentences', () => {
    expect(CARD_COPY.en.added('3 weeks ago')).toBe('Added 3 weeks ago');
    expect(CARD_COPY.en.edited('2 hours ago')).toBe('Edited 2 hours ago');
  });

  it('has non-empty English and Hebrew strings with a Hebrew letter', () => {
    for (const value of Object.values(CARD_COPY.en)) {
      for (const text of sample(value)) expect(text.length).toBeGreaterThan(0);
    }
    // clampToggle only joins two already-translated strings.
    const { clampToggle, ...he } = CARD_COPY.he;
    expect(clampToggle('הצגת עוד', 'x')).toBe('הצגת עוד: \u2068x\u2069');
    for (const value of Object.values(he)) {
      for (const text of sample(value)) expect(text).toMatch(/[א-ת]/);
    }
  });
});
