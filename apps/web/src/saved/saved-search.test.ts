import { describe, expect, it } from 'vitest';
import { parseCardSearch, parseSavedSearch, SAVED_LABEL_NAMES } from './saved-search';

const notALabel = ['pinned', 'Favorite', '', 'toString', 3, ['like'], null, undefined];

describe('parseSavedSearch', () => {
  it('lists the labels in display order', () => {
    expect(Object.keys(SAVED_LABEL_NAMES)).toEqual(['favorite', 'like', 'useful']);
  });

  it.each(['favorite', 'like', 'useful'])('accepts %s', (label) => {
    expect(parseSavedSearch({ label })).toStrictEqual({ label });
  });

  // the key stays, so it overrides the raw value the router merges underneath
  it.each(notALabel)('treats %j as absent', (label) => {
    expect(parseSavedSearch({ label })).toStrictEqual({ label: undefined });
  });
});

describe('parseCardSearch', () => {
  it.each(['/saved', '/saved?label=favorite', '/saved?label=like', '/saved?label=useful'])(
    'accepts %s',
    (back) => {
      expect(parseCardSearch({ back })).toStrictEqual({ back });
    },
  );

  it.each([
    '/d/family',
    'https://example.test/saved',
    '//example.test/saved',
    '/saved/',
    '/saved#x',
    '/saved?x=1',
    '/saved?label=like&x=1',
    '/saved?label=pinned',
    '/saved?label=',
    3,
    ['/saved'],
    undefined,
  ])('treats %j as absent', (back) => {
    expect(parseCardSearch({ back })).toStrictEqual({ back: undefined });
  });
});
