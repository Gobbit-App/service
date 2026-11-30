import { describe, expect, it } from 'vitest';
import { JOIN_COPY } from './join-copy';

describe('JOIN_COPY', () => {
  it('has the same keys in both languages and Hebrew letters in every Hebrew string', () => {
    expect(Object.keys(JOIN_COPY.he)).toEqual(Object.keys(JOIN_COPY.en));
    for (const value of Object.values(JOIN_COPY.he)) expect(value).toMatch(/[א-ת]/);
  });

  it('keeps the name markers in Hebrew sentences', () => {
    expect(JOIN_COPY.he.invitedAs).toContain('{inviter}');
    expect(JOIN_COPY.he.invitedAs).toContain('{role}');
    expect(JOIN_COPY.he.signedInAs).toContain('{name}');
  });
});
