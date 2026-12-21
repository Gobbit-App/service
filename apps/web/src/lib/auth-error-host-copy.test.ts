import { describe, expect, it } from 'vitest';
import { authErrorCopy, parseReason } from './auth-error-copy';
import { authErrorHostCopy } from './auth-error-host-copy';

describe('auth error copy for the callback reasons (062)', () => {
  it('keeps wrong_host and not_member', () => {
    expect(parseReason('wrong_host')).toBe('wrong_host');
    expect(parseReason('not_member')).toBe('not_member');
    expect(authErrorCopy('not_member').title).not.toBe('Sign-in failed');
  });

  it('speaks the deck language on a deck host', () => {
    expect(authErrorHostCopy('not_member', 'he').title).toMatch(/[֐-׿]/);
    expect(authErrorHostCopy('wrong_host', 'en').title).toBe(authErrorCopy('wrong_host').title);
  });

  it('reads a reason a deck host cannot produce as the generic failure', () => {
    expect(authErrorHostCopy('closed', 'he')).toEqual(authErrorHostCopy('unknown', 'he'));
  });
});
