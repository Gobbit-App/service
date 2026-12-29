import { describe, expect, it } from 'vitest';
import { exportErrorMessage } from './export';
import { lastUsedLabel, tokenScope } from './ingest-token-view';
import { noticeText } from './NotificationsSection';
import { SETTINGS_COPY } from './settings-copy';

const samples = (fn: (...args: never[]) => string): string[] =>
  [1, 2, 5].map((n) => (fn as (a: unknown, b: unknown) => string)(n, 'editor'));

const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : typeof value === 'function'
      ? samples(value as (...args: never[]) => string)
      : Object.values(value as object).flatMap(strings);

describe('SETTINGS_COPY', () => {
  it('has Hebrew text for every entry', () => {
    const he = SETTINGS_COPY.he;
    // Passes the name through, isolated; no words of its own.
    for (const text of strings({ ...he, tokens: { ...he.tokens, deckName: '' } }).filter(Boolean)) {
      expect(text).toMatch(/[\u0590-\u05FF]/);
    }
  });

  it('isolates a deck name in Hebrew only', () => {
    expect(SETTINGS_COPY.en.tokens.deckName('Family')).toBe('Family');
    expect(SETTINGS_COPY.he.tokens.deckName('Family')).toBe('\u2068Family\u2069');
  });
});

describe('helpers in Hebrew', () => {
  it('words failures, scopes, dates and notices from the Hebrew copy', () => {
    const he = SETTINGS_COPY.he;
    expect(exportErrorMessage(new Error('English detail'), 'he')).toBe(he.data.exportFailed);
    expect(tokenScope({ deckId: null }, [], 'he')).toBe(he.tokens.unbound);
    expect(tokenScope({ deckId: 'gone' }, [], 'he')).toBe(he.tokens.leftDeck);
    expect(lastUsedLabel(null, undefined, 'he')).toBe(he.tokens.neverUsed);
    expect(noticeText({ tested: 2 }, 'he')).toBe(he.notifications.sent(2));
  });
});
