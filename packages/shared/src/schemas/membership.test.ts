import { describe, it, expect } from 'vitest';
import { inviteCreateSchema, inviteResponseSchema, memberSchema } from './membership';

describe('inviteCreateSchema', () => {
  it('defaults the role to reader', () => {
    expect(inviteCreateSchema.parse({ email: 'a@b.co' })).toEqual({
      email: 'a@b.co',
      role: 'reader',
    });
  });

  it('accepts maintainer', () => {
    expect(inviteCreateSchema.parse({ email: 'a@b.co', role: 'maintainer' }).role).toBe(
      'maintainer',
    );
  });

  it('rejects unknown roles', () => {
    expect(inviteCreateSchema.safeParse({ email: 'a@b.co', role: 'admin' }).success).toBe(false);
  });

  it.each(['nope', 'a@', '@b.co', ''])('rejects malformed email %j', (email) => {
    expect(inviteCreateSchema.safeParse({ email }).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(inviteCreateSchema.safeParse({ email: 'a@b.co', extra: 1 }).success).toBe(false);
  });

  it('accepts a username instead of an email', () => {
    expect(inviteCreateSchema.parse({ username: 'ana' })).toEqual({
      username: 'ana',
      role: 'reader',
    });
  });

  it('needs exactly one of email or username', () => {
    expect(inviteCreateSchema.safeParse({ email: 'a@b.co', username: 'ana' }).success).toBe(false);
    expect(inviteCreateSchema.safeParse({ role: 'reader' }).success).toBe(false);
    expect(inviteCreateSchema.safeParse({ username: '' }).success).toBe(false);
    expect(inviteCreateSchema.safeParse({ username: 'x'.repeat(31) }).success).toBe(false);
  });
});

describe('memberSchema', () => {
  const row = {
    userId: null,
    inviteId: 'inv_1',
    email: null,
    displayName: 'Member',
    username: null,
    initials: '',
    photo: null,
    role: 'reader',
    invitedAt: '2026-01-01T00:00:00.000Z',
    invitedBy: null,
    acceptedAt: null,
    implicit: false,
    expired: true,
  };

  it('accepts an address-invite row with no user', () => {
    expect(memberSchema.safeParse(row).success).toBe(true);
  });

  it('requires inviteId and expired', () => {
    const { inviteId: _inviteId, ...noInvite } = row;
    const { expired: _expired, ...noExpired } = row;
    expect(memberSchema.safeParse(noInvite).success).toBe(false);
    expect(memberSchema.safeParse(noExpired).success).toBe(false);
  });

  it('wraps the invite response member', () => {
    expect(inviteResponseSchema.safeParse({ member: row }).success).toBe(true);
    expect(inviteResponseSchema.safeParse({ membership: row }).success).toBe(false);
  });
});
