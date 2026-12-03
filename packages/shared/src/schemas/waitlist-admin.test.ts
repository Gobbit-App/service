import { describe, expect, it } from 'vitest';
import { adminWaitlistInviteBodySchema as body } from './waitlist-admin';

const deckId = '0b1c1f0e-5f3e-4b1a-9d7e-3a1f2b4c5d6e';

describe('adminWaitlistInviteBodySchema', () => {
  it('accepts no deck, or a deck with reader or editor', () => {
    expect(body.safeParse({}).success).toBe(true);
    expect(body.safeParse({ deckId, role: 'reader' }).success).toBe(true);
    expect(body.safeParse({ deckId, role: 'editor' }).success).toBe(true);
  });

  it.each(['owner', 'maintainer'])('parses the %s role (the service answers 409, D532)', (role) => {
    expect(body.safeParse({ deckId, role }).success).toBe(true);
  });

  it('refuses a role that is no member role', () => {
    expect(body.safeParse({ deckId, role: 'admin' }).success).toBe(false);
  });

  it('refuses a deckId without a role', () => {
    expect(body.safeParse({ deckId }).success).toBe(false);
  });

  it('refuses extra keys', () => {
    expect(body.safeParse({ deckId, role: 'reader', x: 1 }).success).toBe(false);
  });
});
