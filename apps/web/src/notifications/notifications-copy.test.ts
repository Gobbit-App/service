import { describe, expect, it } from 'vitest';
import { NOTIFICATIONS_COPY } from './notifications-copy';

const HEBREW = /[\u0590-\u05FF]/;
const { he } = NOTIFICATIONS_COPY;

describe('notifications copy', () => {
  it('words every Hebrew entry', () => {
    // the deck joiner adds no word of its own
    const worded = Object.entries(he).filter(([key]) => key !== 'withDeck');
    const lines = worded.flatMap(([, entry]) => {
      if (typeof entry === 'string') return [entry];
      return [1, 2, 5].map((n) => (entry as (a: unknown, b: unknown) => string)(n, n));
    });
    for (const line of lines) expect(line).toMatch(HEBREW);
  });

  it('has its own singular and dual counts, and isolates the deck name', () => {
    expect(he.bellPending(2)).toBe('התראות, שתיים ממתינות');
    expect(he.bellOverdue(5, 1)).toBe('התראות, 5 ממתינות, אחת באיחור');
    expect(he.withDeck('Home', 'x')).toBe('\u2068Home\u2069 · x');
  });
});
