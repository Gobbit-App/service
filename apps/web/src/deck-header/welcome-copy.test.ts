import { describe, expect, it } from 'vitest';
import { WELCOME_COPY } from './welcome-copy';

describe('WELCOME_COPY', () => {
  it('has the same keys in both languages, all non-empty', () => {
    expect(Object.keys(WELCOME_COPY.he)).toEqual(Object.keys(WELCOME_COPY.en));
    for (const value of Object.values(WELCOME_COPY.en)) expect(value.length).toBeGreaterThan(0);
  });

  it('has Hebrew strings with a Hebrew letter and the name slots', () => {
    for (const value of Object.values(WELCOME_COPY.he)) expect(value).toMatch(/[א-ת]/);
    for (const language of ['en', 'he'] as const) {
      expect(WELCOME_COPY[language].title).toContain('{name}');
      expect(WELCOME_COPY[language].invitedBy).toContain('{name}');
    }
  });
});
