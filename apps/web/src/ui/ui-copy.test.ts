import { describe, expect, it } from 'vitest';
import { UI_COPY } from './ui-copy';

describe('UI_COPY', () => {
  it('has the same keys in both languages, all non-empty', () => {
    expect(Object.keys(UI_COPY.he)).toEqual(Object.keys(UI_COPY.en));
    for (const value of Object.values(UI_COPY.en)) expect(value.length).toBeGreaterThan(0);
  });

  it('has Hebrew strings with a Hebrew letter', () => {
    for (const value of Object.values(UI_COPY.he)) expect(value).toMatch(/[א-ת]/);
  });
});
