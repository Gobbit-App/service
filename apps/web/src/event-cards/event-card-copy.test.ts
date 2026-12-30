import { describe, expect, it } from 'vitest';
import { EVENT_CARD_COPY } from './event-card-copy';

const texts = ({ status, ...rest }: (typeof EVENT_CARD_COPY)['he']): string[] => [
  status.ended('x'),
  status.now,
  status.nowUntil('x'),
  status.today('x'),
  status.tomorrow('x'),
  status.inDays(2, 'x'),
  status.inDays(5, 'x'),
  ...Object.values(rest).map((v) => (typeof v === 'function' ? v('x') : v)),
];

describe('EVENT_CARD_COPY', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(EVENT_CARD_COPY.he)).toEqual(Object.keys(EVENT_CARD_COPY.en));
    expect(Object.keys(EVENT_CARD_COPY.he.status)).toEqual(Object.keys(EVENT_CARD_COPY.en.status));
  });

  it('has Hebrew letters in every Hebrew entry', () => {
    for (const text of texts(EVENT_CARD_COPY.he)) expect(text).toMatch(/[א-ת]/);
  });

  it('uses the Hebrew dual for two days', () => {
    expect(EVENT_CARD_COPY.he.status.inDays(2, 'x')).toBe('בעוד יומיים · x');
    expect(EVENT_CARD_COPY.he.status.inDays(5, 'x')).toBe('בעוד 5 ימים · x');
  });
});
