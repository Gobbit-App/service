import { describe, expect, it } from 'vitest';
import { DECK_HEADER_COPY } from './deck-header-copy';

describe('DECK_HEADER_COPY', () => {
  it('has non-empty Hebrew for every entry, with the name slot kept', () => {
    for (const value of Object.values(DECK_HEADER_COPY.he)) {
      expect(typeof value === 'function' ? value('x') : value).toMatch(/[א-ת]/);
    }
    expect(DECK_HEADER_COPY.he.moreFrom).toContain('{name}');
    expect(DECK_HEADER_COPY.he.categoryLabel('Soup')).toContain('\u2068Soup\u2069');
  });
});
