import { describe, expect, it } from 'vitest';
import { REMINDER_COPY } from './reminder-copy';

const HEBREW = /[\u0590-\u05FF]/;
const { he } = REMINDER_COPY;

describe('reminder copy', () => {
  it('words every Hebrew entry', () => {
    // the resolution joiner adds no word of its own
    const worded = Object.entries(he).filter(([key]) => key !== 'withResolution');
    const lines = worded.flatMap(([, entry]) => {
      if (typeof entry === 'string') return [entry];
      if (typeof entry === 'object') return Object.values(entry);
      return [1, 2, 5].map((n) => (entry as (a: unknown, b: unknown) => string)(n, 'x'));
    });
    for (const line of lines) expect(line).toMatch(HEBREW);
    expect(Object.keys(he.types)).toEqual(Object.keys(REMINDER_COPY.en.types));
  });

  it('words "by you" as one word, and isolates other names', () => {
    expect(he.doneBy(he.you)).toBe('בוצע על ידכם');
    expect(he.dismissedBy('Dana')).toContain('\u2068Dana\u2069');
  });
});
