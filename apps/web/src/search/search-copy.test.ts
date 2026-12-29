import { describe, expect, it } from 'vitest';
import { SEARCH_COPY } from './search-copy';

const text = (value: string | ((q: string) => string)) =>
  typeof value === 'string' ? value : value('x');

describe('SEARCH_COPY', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(SEARCH_COPY.he)).toEqual(Object.keys(SEARCH_COPY.en));
  });

  it('has non-empty English and Hebrew strings with a Hebrew letter', () => {
    for (const value of Object.values(SEARCH_COPY.en)) expect(text(value)).not.toBe('');
    for (const value of Object.values(SEARCH_COPY.he)) expect(text(value)).toMatch(/[א-ת]/);
  });

  it('isolates the query in the Hebrew no-match title only', () => {
    expect(SEARCH_COPY.he.noMatch('soup')).toContain('\u2068soup\u2069');
    expect(SEARCH_COPY.en.noMatch('soup')).toBe('No cards match “soup”');
  });
});
