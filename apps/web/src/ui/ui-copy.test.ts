import { describe, expect, it } from 'vitest';
import { UI_COPY } from './ui-copy';

const strings = (copy: object): string[] =>
  Object.values(copy).flatMap((value) =>
    typeof value === 'function' ? [1, 2, 5].map((n) => String(value(n, n))) : [String(value)],
  );

describe('UI_COPY', () => {
  it('has the same keys in both languages, all non-empty', () => {
    expect(Object.keys(UI_COPY.he)).toEqual(Object.keys(UI_COPY.en));
    for (const text of strings(UI_COPY.en)) expect(text.length).toBeGreaterThan(0);
  });

  it('has Hebrew strings with a Hebrew letter', () => {
    for (const text of strings(UI_COPY.he)) expect(text).toMatch(/[א-ת]/);
  });
});
