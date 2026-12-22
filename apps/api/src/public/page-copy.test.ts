import { describe, expect, it } from 'vitest';
import { PAGE_COPY } from './page-copy';

const HEBREW_LETTER = /\p{Script=Hebrew}/u;

function samples(section: Record<string, unknown>): string[] {
  return Object.values(section).flatMap((v) => {
    if (typeof v === 'string') return [v];
    if (typeof v === 'object') return samples(v as Record<string, unknown>);
    const fn = v as (p: Record<string, unknown>) => string;
    const args = { site: 'Gobbit', deck: 'Deck', category: 'Cat', duration: '1:05', max: 500 };
    return [fn({ ...args, count: 1 }), fn({ ...args, count: 3 })];
  });
}

describe('PAGE_COPY', () => {
  it('has the same keys in both languages', () => {
    for (const section of ['page', 'item', 'event', 'report'] as const) {
      expect(Object.keys(PAGE_COPY.he[section])).toEqual(Object.keys(PAGE_COPY.en[section]));
    }
  });

  it("keeps today's English wording", () => {
    expect(PAGE_COPY.en.page.openInApp({ site: 'Gobbit' })).toBe('Open in Gobbit');
    expect(PAGE_COPY.en.item.pages({ count: 2 })).toBe('2 pages');
    expect(PAGE_COPY.en.event.everyYear).toBe('every year');
  });

  it('has non-empty Hebrew with a Hebrew letter in every string', () => {
    for (const section of Object.values(PAGE_COPY.he)) {
      for (const s of samples(section)) {
        expect(s).not.toBe('');
        expect(s).toMatch(HEBREW_LETTER);
      }
    }
  });
});
