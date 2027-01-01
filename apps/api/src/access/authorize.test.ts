import { describe, it, expect, vi } from 'vitest';
import { HttpError } from '../errors/http-errors';
import { authorize, resolveRole } from './authorize';

const user = {
  id: 'u1',
  accountId: 'acc-1',
  email: 'a@b.c',
  displayName: 'A',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};
const deck = { id: 'd1', ownerAccountId: 'acc-2' };
const ownDeck = { id: 'd2', ownerAccountId: 'acc-1' };

describe('resolveRole', () => {
  it('returns owner for the owner account even with a stray membership row', () => {
    const stray = { role: 'reader' as const, acceptedAt: new Date() };
    expect(resolveRole(user, ownDeck, stray)).toBe('owner');
  });

  it('returns null for a pending membership', () => {
    expect(resolveRole(user, deck, { role: 'editor', acceptedAt: null })).toBeNull();
  });

  it('returns the role of an accepted membership', () => {
    expect(resolveRole(user, deck, { role: 'editor', acceptedAt: new Date() })).toBe('editor');
  });

  it('returns null for a soft-deleted membership', () => {
    const m = { role: 'editor' as const, acceptedAt: new Date(), deletedAt: new Date() };
    expect(resolveRole(user, deck, m)).toBeNull();
  });

  it('returns null without a membership', () => {
    expect(resolveRole(user, deck, null)).toBeNull();
  });
});

describe('authorize', () => {
  it('throws 404 when the caller has no role', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue(null),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    const err = await authorize(user, deck, 'deck.read', memberships).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(404);
  });

  it('throws 403 with permission and role extensions when the role lacks the permission', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue({ role: 'reader', acceptedAt: new Date() }),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    const err = await authorize(user, deck, 'deck.delete', memberships).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(403);
    expect(err.extensions).toEqual({ permission: 'deck.delete', role: 'reader' });
  });

  it('returns the role when allowed', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue({ role: 'editor', acceptedAt: new Date() }),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    await expect(authorize(user, deck, 'item.create', memberships)).resolves.toBe('editor');
    expect(memberships.findActive).toHaveBeenCalledWith('d1', 'u1');
  });

  it('skips the membership lookup for the owner account', async () => {
    const memberships = { findActive: vi.fn(), hasActiveDomain: vi.fn().mockResolvedValue(false) };
    await expect(authorize(user, ownDeck, 'deck.delete', memberships)).resolves.toBe('owner');
    expect(memberships.findActive).not.toHaveBeenCalled();
  });

  describe('domain scope (D599)', () => {
    const editor = { role: 'editor' as const, acceptedAt: new Date() };
    const lookup = (onDomain: boolean) => ({
      findActive: vi.fn().mockResolvedValue(editor),
      hasActiveDomain: vi.fn().mockResolvedValue(onDomain),
    });
    const scoped = (deckId: string) => ({ ...user, scope: { deckId, domainId: 'dom1' } });

    it('lets a scoped session reach its own deck without asking about the domain', async () => {
      const m = lookup(true);
      await expect(authorize(scoped('d1'), deck, 'item.read', m)).resolves.toBe('editor');
      expect(m.hasActiveDomain).not.toHaveBeenCalled();
    });

    it('answers the member 404 for another deck, tagged other_deck', async () => {
      const err = await authorize(scoped('d9'), deck, 'item.read', lookup(false)).catch((e) => e);
      expect(err).toMatchObject({
        status: 404,
        detail: 'Deck not found',
        scopeReason: 'other_deck',
      });
    });

    it('answers 404 deck_on_domain to a main session, unless the caller is no session', async () => {
      const err = await authorize(user, deck, 'item.read', lookup(true)).catch((e) => e);
      expect(err).toMatchObject({ status: 404, scopeReason: 'deck_on_domain' });
      await expect(
        authorize(user, deck, 'item.read', lookup(true), undefined, { notASession: true }),
      ).resolves.toBe('editor');
    });
  });
});
