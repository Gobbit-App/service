import { describe, expect, it } from 'vitest';
import { SIGN_IN_COPY } from './sign-in-copy';

describe('SIGN_IN_COPY', () => {
  it('has non-empty Hebrew strings with a Hebrew letter, and the address slot', () => {
    for (const value of Object.values(SIGN_IN_COPY.he)) {
      expect(value).toMatch(/[א-ת]/);
    }
    expect(SIGN_IN_COPY.he.sentBody).toContain('{email}');
    expect(SIGN_IN_COPY.he.hostLead).toContain('{deck}');
    expect(SIGN_IN_COPY.en.hostLead).toContain('{deck}');
    expect(SIGN_IN_COPY.en.sentBody).toContain('{email}');
  });

  it('has the Google button label in both languages', () => {
    expect(SIGN_IN_COPY.en.google).toBe('Continue with Google');
    expect(SIGN_IN_COPY.he.google).toMatch(/[א-ת]/);
  });

  it('has the same keys in both languages, all non-empty', () => {
    expect(Object.keys(SIGN_IN_COPY.he)).toEqual(Object.keys(SIGN_IN_COPY.en));
    for (const value of Object.values(SIGN_IN_COPY.en)) expect(value.length).toBeGreaterThan(0);
  });
});
