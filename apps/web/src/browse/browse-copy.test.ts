import { describe, expect, it } from 'vitest';
import { BROWSE_COPY } from './browse-copy';

const HEBREW = /[֐-׿]/;

describe('BROWSE_COPY', () => {
  it('has a Hebrew string with a Hebrew letter for every key', () => {
    const he = BROWSE_COPY.he;
    expect(Object.keys(he)).toEqual(Object.keys(BROWSE_COPY.en));
    const strings = (value: unknown): string[] =>
      typeof value === 'string'
        ? [value]
        : typeof value === 'function'
          ? [value('אוכל', 2)]
          : Array.isArray(value)
            ? value.flatMap(strings)
            : Object.values(value as object).flatMap(strings);
    for (const value of Object.values(he)) {
      for (const text of strings(value)) expect(text).toMatch(HEBREW);
    }
  });

  it('has Hebrew singular and dual card counts', () => {
    const { cardCount } = BROWSE_COPY.he;
    expect([1, 2, 5].map(cardCount)).toEqual(['כרטיס אחד', 'שני כרטיסים', '5 כרטיסים']);
  });

  it('keeps names inside the sentence', () => {
    expect(BROWSE_COPY.he.endIn('Food')).toContain('Food');
    expect(BROWSE_COPY.he.continueTo('Food')).toContain('Food');
    expect(BROWSE_COPY.he.categoryChoose('Food')).toContain('Food');
    expect(BROWSE_COPY.he.browseCategory('Food')).toContain('Food');
  });
});
