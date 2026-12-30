import { describe, expect, it } from 'vitest';
import { APP_COPY, type AppCopy } from './app-copy';

const strings = (copy: AppCopy) =>
  Object.values(copy).map((v) => (typeof v === 'function' ? v(2) : v));

describe('APP_COPY', () => {
  it('has the same keys in both languages, all non-empty', () => {
    expect(Object.keys(APP_COPY.he)).toEqual(Object.keys(APP_COPY.en));
    for (const value of strings(APP_COPY.en)) expect(value.length).toBeGreaterThan(0);
  });

  it('has Hebrew strings with a Hebrew letter', () => {
    for (const value of strings(APP_COPY.he)) expect(value).toMatch(/[א-ת]/);
  });
});
