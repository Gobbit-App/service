import { describe, it, expect } from 'vitest';
import { parseReason, authErrorCopy } from './auth-error-copy';

describe('parseReason', () => {
  it('should return "invalid" for "invalid"', () => {
    expect(parseReason('invalid')).toBe('invalid');
  });

  it('should return "used" for "used"', () => {
    expect(parseReason('used')).toBe('used');
  });

  it('should return "expired" for "expired"', () => {
    expect(parseReason('expired')).toBe('expired');
  });

  it('should return "onboarding" for "onboarding"', () => {
    expect(parseReason('onboarding')).toBe('onboarding');
  });

  it('should return "closed" for "closed" (D222)', () => {
    expect(parseReason('closed')).toBe('closed');
  });

  it('should return "invite_gone" for "invite_gone"', () => {
    expect(parseReason('invite_gone')).toBe('invite_gone');
  });

  it('should return "replaced" for "replaced"', () => {
    expect(parseReason('replaced')).toBe('replaced');
  });

  it('should return "unknown" for undefined', () => {
    expect(parseReason(undefined)).toBe('unknown');
  });

  it('should return "unknown" for 42', () => {
    expect(parseReason(42)).toBe('unknown');
  });

  it('should return "unknown" for other strings', () => {
    expect(parseReason('other')).toBe('unknown');
  });
});

describe('authErrorCopy', () => {
  it('should return correct copy for "invalid"', () => {
    const copy = authErrorCopy('invalid');
    expect(copy.title).toBe("That link doesn't work");
    expect(copy.body).toBe('The sign-in link is not valid. Request a new one below.');
  });

  it('should return correct copy for "used"', () => {
    const copy = authErrorCopy('used');
    expect(copy.title).toBe('That link was already used');
    expect(copy.body).toBe('Each sign-in link works once. Request a new one below.');
  });

  it('should return correct copy for "expired"', () => {
    const copy = authErrorCopy('expired');
    expect(copy.title).toBe('That link has expired');
    expect(copy.body).toBe('Sign-in links last 15 minutes. Request a new one below.');
  });

  it('should return correct copy for "onboarding"', () => {
    const copy = authErrorCopy('onboarding');
    expect(copy.title).toBe("We couldn't set up your deck");
    expect(copy.body).toBe(
      'Sign-in stopped before it finished. Try the same link again, or request a new one below.',
    );
  });

  it('should return correct copy for "unknown"', () => {
    const copy = authErrorCopy('unknown');
    expect(copy.title).toBe('Sign-in failed');
    expect(copy.body).toBe('Something went wrong. Request a new link below.');
  });

  it('should say the invite stopped and offer the waitlist for "invite_gone"', () => {
    const copy = authErrorCopy('invite_gone');
    expect(copy.title).toBe('That invite is no longer valid');
    expect(copy.body).toContain('Join the waitlist');
  });

  it('should say a newer invite was sent for "replaced"', () => {
    const copy = authErrorCopy('replaced');
    expect(copy.title).toBe('A newer invite was sent');
    expect(copy.body).toContain('newer');
  });

  it('should explain the registration gate for "closed" (D222)', () => {
    const copy = authErrorCopy('closed');
    expect(copy.title).toBe('Gobbit is invite-only for now');
    expect(copy.body).toContain('Join the waitlist');
  });

  it.each(['google_cancelled', 'google_failed', 'google_unverified', 'google_off', 'waitlisted'])(
    'should give a one-line message for "%s" (058)',
    (reason) => {
      const copy = authErrorCopy(parseReason(reason));
      expect(copy.title).not.toBe('Sign-in failed');
      expect(copy.body.length).toBeGreaterThan(0);
      expect(copy.body).not.toContain('\n');
    },
  );

  it('should name the waitlist for "waitlisted" and the email link for the Google reasons (058)', () => {
    expect(authErrorCopy(parseReason('waitlisted')).body).toContain('waitlist');
    for (const r of ['google_cancelled', 'google_failed', 'google_unverified', 'google_off']) {
      expect(authErrorCopy(parseReason(r)).body).toContain('email link');
    }
  });
});

describe('parseReason Google reasons (058)', () => {
  it.each(['google_cancelled', 'google_failed', 'google_unverified', 'google_off', 'waitlisted'])(
    'should keep "%s"',
    (reason) => {
      expect(parseReason(reason)).toBe(reason);
    },
  );
});
