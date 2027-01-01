import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { CurrentUser } from '../types';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import type { DeckDecisions } from './decks.events';
import { createDecksService } from './decks.service';

vi.mock('../lib/slug', async () => {
  const { default: slugify } = await import('@sindresorhus/slugify');
  const { SLUG_MAX } = await import('@gobbit/shared');

  const implementation = (input: string): string => {
    if (input === 'שלום') return '';
    let slug = slugify(input);
    if (slug.length > SLUG_MAX) slug = slug.slice(0, SLUG_MAX);
    slug = slug.replace(/-+$/, '');
    return slug;
  };

  return { toSlug: vi.fn(implementation) };
});

describe('createDecksService', () => {
  let service: ReturnType<typeof createDecksService>;
  let decksRepo: any;
  let categoriesRepo: any;
  let membershipsRepo: any;
  let user: CurrentUser;
  let capture: ReturnType<typeof captureLogger>;

  beforeEach(() => {
    decksRepo = {
      listByOwner: vi.fn(),
      findById: vi.fn(),
      findBySlug: vi.fn(),
      findDefaultForAccount: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      update: vi.fn(),
      softDelete: vi.fn(),
    };

    categoriesRepo = {
      listByDeck: vi.fn(),
      findBySlug: vi.fn(),
      findDefault: vi.fn(),
      findExistingIds: vi.fn(),
      maxPosition: vi.fn(),
      create: vi.fn(),
    };

    membershipsRepo = {
      findActive: vi.fn().mockResolvedValue(null),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
      dismissWelcome: vi.fn().mockResolvedValue(true),
    };
    capture = captureLogger();

    service = createDecksService({
      recentStep: { forDeck: () => {}, require: () => {} },
      decks: decksRepo,
      categories: categoriesRepo,
      memberships: membershipsRepo,
      users: { ownDeckNoteDue: vi.fn().mockResolvedValue(false), findById: vi.fn() },
      decisions: decisionLogger<DeckDecisions>('deck', { parent: capture.logger }),
    });

    user = {
      id: 'user-1',
      accountId: 'account-1',
      email: 'test@example.com',
      displayName: 'test',
      secondStepAt: new Date(),
      hasMethod: true,
      stepPassed: true,
    };
  });

  describe('create', () => {
    it('derives slug from name and creates deck with correct defaults', async () => {
      const mockDeck = {
        id: 'pb-1',
        kind: 'personal' as const,
        slug: 'my-family',
        name: 'My Family',
        ownerAccountId: user.accountId,
        isPublic: false,
        createdAt: new Date('2024-01-01T00:00:00.000Z'),
        updatedAt: new Date('2024-01-01T00:00:00.000Z'),
        deletedAt: null,
      };

      const mockCategory = {
        id: 'cat-1',
        deckId: 'pb-1',
        slug: 'general',
        name: 'General',
        visibility: 'shared' as const,
        isDefault: true,
        position: 0,
        createdAt: new Date('2024-01-01T00:00:00.000Z'),
        updatedAt: new Date('2024-01-01T00:00:00.000Z'),
        deletedAt: null,
      };

      decksRepo.create.mockResolvedValue(mockDeck);
      categoriesRepo.listByDeck.mockResolvedValue([mockCategory]);

      const result = await service.create(user, { name: 'My Family' }, { requestId: 'req-1' });

      expect(decksRepo.create).toHaveBeenCalledWith({
        name: 'My Family',
        slug: 'my-family',
        kind: 'personal',
        isPublic: false,
        ownerAccountId: user.accountId,
      });

      expect(categoriesRepo.listByDeck).toHaveBeenCalledWith('pb-1', 'owner');
      expect(result.role).toBe('owner');

      expect(result.categories).toHaveLength(1);
      expect(result.categories[0].slug).toBe('general');
    });

    it('throws 400 with slug error when derived slug is empty', async () => {
      await expect(
        service.create(user, { name: 'שלום' }, { requestId: 'req-1' }),
      ).rejects.toMatchObject({
        status: 400,
        type: '/problems/bad-request',
        detail: expect.stringContaining('Could not derive a slug'),
        errors: expect.arrayContaining([
          expect.objectContaining({
            path: 'slug',
            message: 'Required',
          }),
        ]),
      });

      expect(decksRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a name that derives the reserved slug "me" with 400', async () => {
      await expect(
        service.create(user, { name: 'Me' }, { requestId: 'req-1' }),
      ).rejects.toMatchObject({
        status: 400,
        type: '/problems/bad-request',
        errors: [expect.objectContaining({ path: 'slug', message: '"me" is reserved' })],
      });

      expect(decksRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('get (welcome)', () => {
    it('skips the membership read for the owning account', async () => {
      decksRepo.findBySlug.mockResolvedValue({
        id: 'pb-1',
        kind: 'shared' as const,
        slug: 'mine',
        ownerAccountId: 'account-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.get(user, 'mine');

      expect(result.welcome).toBeNull();
      expect(membershipsRepo.findActive).not.toHaveBeenCalled();
    });
  });

  describe('dismissWelcome (deck.welcome_dismiss)', () => {
    const sharedDeck = { id: 'pb-3', kind: 'shared', slug: 'fam', ownerAccountId: 'other' };
    const ctx = { requestId: 'req-1' };

    beforeEach(() => {
      decksRepo.findBySlug.mockResolvedValue(sharedDeck);
      membershipsRepo.findActive.mockResolvedValue({
        id: 'm-1',
        role: 'reader',
        acceptedAt: new Date(),
      });
    });

    it('logs dismissed on the first dismissal', async () => {
      await service.dismissWelcome(user, 'fam', ctx);

      expect(membershipsRepo.dismissWelcome).toHaveBeenCalledWith('m-1', expect.any(Date));
      await capture.flush();
      const line = expectDecision(capture.lines, 'deck.welcome_dismiss', { outcome: 'dismissed' });
      expect(line).toMatchObject({
        requestId: 'req-1',
        userId: 'user-1',
        deckId: 'pb-3',
        membershipId: 'm-1',
      });
      expect(JSON.stringify(line)).not.toContain('test@example.com');
    });

    it('logs already_dismissed when nothing changed', async () => {
      membershipsRepo.dismissWelcome.mockResolvedValue(false);

      await service.dismissWelcome(user, 'fam', ctx);

      await capture.flush();
      expectDecision(capture.lines, 'deck.welcome_dismiss', { outcome: 'already_dismissed' });
    });

    it('logs no_membership for the owning account, without touching the repo', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...sharedDeck, ownerAccountId: 'account-1' });

      await service.dismissWelcome(user, 'fam', ctx);

      expect(membershipsRepo.dismissWelcome).not.toHaveBeenCalled();
      await capture.flush();
      const line = expectDecision(capture.lines, 'deck.welcome_dismiss', {
        outcome: 'no_membership',
      });
      expect(line).toMatchObject({ requestId: 'req-1', userId: 'user-1', deckId: 'pb-3' });
      expect(line).not.toHaveProperty('membershipId');
    });

    it('answers 404 and logs nothing when the deck is unreadable', async () => {
      membershipsRepo.findActive.mockResolvedValue(null);

      await expect(service.dismissWelcome(user, 'fam', ctx)).rejects.toMatchObject({ status: 404 });
      await capture.flush();
      expect(capture.lines.filter((l) => l.event === 'deck.welcome_dismiss')).toEqual([]);
    });
  });

  describe('get', () => {
    it('returns 404 when deck is owned by another account', async () => {
      const otherUserDeck = {
        id: 'pb-3',
        kind: 'personal' as const,
        slug: 'other-family',
        name: 'Other Family',
        ownerAccountId: 'other-account-id',
        isPublic: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      decksRepo.findBySlug.mockResolvedValue(otherUserDeck);

      await expect(service.get(user, 'other-family')).rejects.toMatchObject({
        status: 404,
        type: '/problems/not-found',
      });
      expect(membershipsRepo.findActive).toHaveBeenCalledWith('pb-3', user.id);
    });

    it('returns the deck with the member role for an accepted reader', async () => {
      decksRepo.findBySlug.mockResolvedValue({
        id: 'pb-3',
        kind: 'shared' as const,
        slug: 'other-family',
        name: 'Other Family',
        ownerAccountId: 'other-account-id',
        isPublic: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      membershipsRepo.findActive.mockResolvedValue({ role: 'reader', acceptedAt: new Date() });

      const result = await service.get(user, 'other-family');

      expect(result.role).toBe('reader');
    });

    it('ignores a pending (unaccepted) membership', async () => {
      decksRepo.findBySlug.mockResolvedValue({
        id: 'pb-3',
        ownerAccountId: 'other-account-id',
        slug: 'other-family',
      });
      membershipsRepo.findActive.mockResolvedValue({ role: 'editor', acceptedAt: null });

      await expect(service.get(user, 'other-family')).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('remove', () => {
    const deck = {
      id: '00000000-0000-4000-8000-000000000001',
      kind: 'shared' as const,
      slug: 'fam',
      name: 'Fam',
      isPublic: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    it('soft-deletes an owned deck', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...deck, ownerAccountId: user.accountId });
      await service.remove(user, 'fam');
      expect(decksRepo.softDelete).toHaveBeenCalledWith(deck.id);
    });

    it('403s an editor member without deleting', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...deck, ownerAccountId: 'someone-else' });
      membershipsRepo.findActive.mockResolvedValue({ role: 'editor', acceptedAt: new Date() });
      await expect(service.remove(user, 'fam')).rejects.toMatchObject({ status: 403 });
      expect(decksRepo.softDelete).not.toHaveBeenCalled();
    });

    it('403s a co-owner (owner membership) without deleting (D50)', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...deck, ownerAccountId: 'someone-else' });
      membershipsRepo.findActive.mockResolvedValue({ role: 'owner', acceptedAt: new Date() });
      await expect(service.remove(user, 'fam')).rejects.toMatchObject({
        status: 403,
        type: '/problems/forbidden',
      });
      expect(decksRepo.softDelete).not.toHaveBeenCalled();
    });

    it("404s on another account's deck without deleting", async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...deck, ownerAccountId: 'someone-else' });
      await expect(service.remove(user, 'fam')).rejects.toMatchObject({ status: 404 });
      expect(decksRepo.softDelete).not.toHaveBeenCalled();
    });

    it('409s on the personal deck without deleting (Phase 3B)', async () => {
      decksRepo.findDefaultForAccount.mockResolvedValue({
        ...deck,
        kind: 'personal',
        isDefault: true,
        ownerAccountId: user.accountId,
      });
      await expect(service.remove(user, 'me')).rejects.toMatchObject({
        status: 409,
        type: '/problems/personal-deck',
        detail: "The personal deck can't be deleted",
      });
      expect(decksRepo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('update (personal deck, Phase 3B)', () => {
    const personal = {
      id: '00000000-0000-4000-8000-000000000002',
      kind: 'personal' as const,
      slug: 'personal-account-1',
      name: 'My deck',
      isPublic: false,
      isDefault: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    beforeEach(() => {
      decksRepo.findDefaultForAccount.mockResolvedValue({
        ...personal,
        ownerAccountId: user.accountId,
      });
      decksRepo.update.mockImplementation(async (_id: string, patch: object) => ({
        ...personal,
        ...patch,
        ownerAccountId: user.accountId,
      }));
    });

    it('allows renaming the personal deck and keeps addressing it as me', async () => {
      const result = await service.update(user, 'me', { name: 'Home' });
      expect(decksRepo.update).toHaveBeenCalledWith(personal.id, { name: 'Home' });
      expect(result).toMatchObject({ slug: 'me', isDefault: true, name: 'Home' });
    });

    it('409s when the slug is changed', async () => {
      await expect(service.update(user, 'me', { slug: 'other' })).rejects.toMatchObject({
        status: 409,
        type: '/problems/personal-deck',
      });
      expect(decksRepo.update).not.toHaveBeenCalled();
    });

    it('409s when visibility is changed', async () => {
      await expect(service.update(user, 'me', { isPublic: true })).rejects.toMatchObject({
        status: 409,
        type: '/problems/personal-deck',
      });
      expect(decksRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('update language (deck.update, D501)', () => {
    const ctx = { requestId: 'req-9' };
    const shared = {
      id: '00000000-0000-4000-8000-000000000003',
      kind: 'shared' as const,
      slug: 'fam',
      name: 'Fam',
      isPublic: false,
      isDefault: false,
      language: 'en',
      ownerAccountId: 'account-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };
    const lines = async () => {
      await capture.flush();
      return capture.lines.filter((l) => l.event === 'deck.update');
    };

    beforeEach(() => {
      decksRepo.findBySlug.mockResolvedValue(shared);
      decksRepo.update.mockImplementation(async (_id: string, patch: object) => ({
        ...shared,
        ...patch,
      }));
    });

    it('lets the owner change it, purges, and logs updated with the new language', async () => {
      const purgeDeck = vi.fn();
      service = createDecksService({
        recentStep: { forDeck: () => {}, require: () => {} },
        decks: decksRepo,
        categories: categoriesRepo,
        memberships: membershipsRepo,
        users: { ownDeckNoteDue: vi.fn().mockResolvedValue(false), findById: vi.fn() },
        decisions: decisionLogger<DeckDecisions>('deck', { parent: capture.logger }),
        purgeDeck,
      });

      const result = await service.update(user, 'fam', { language: 'he' }, ctx);

      expect(result.language).toBe('he');
      expect(purgeDeck).toHaveBeenCalledWith(shared.id);
      const [line] = await lines();
      expect(line).toMatchObject({
        outcome: 'updated',
        changes: ['language'],
        language: 'he',
        requestId: 'req-9',
        userId: 'user-1',
        deckId: shared.id,
        role: 'owner',
      });
    });

    it('lets a co-owner change it', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...shared, ownerAccountId: 'someone-else' });
      membershipsRepo.findActive.mockResolvedValue({ role: 'owner', acceptedAt: new Date() });

      await service.update(user, 'fam', { language: 'he' }, ctx);

      expect(decksRepo.update).toHaveBeenCalledWith(shared.id, { language: 'he' });
      expect((await lines())[0]).toMatchObject({ outcome: 'updated', role: 'owner' });
    });

    it('refuses a maintainer with ownerRequired and logs not_owner', async () => {
      decksRepo.findBySlug.mockResolvedValue({ ...shared, ownerAccountId: 'someone-else' });
      membershipsRepo.findActive.mockResolvedValue({
        role: 'maintainer',
        acceptedAt: new Date(),
      });

      await expect(service.update(user, 'fam', { language: 'he' }, ctx)).rejects.toMatchObject({
        status: 403,
      });
      expect(decksRepo.update).not.toHaveBeenCalled();
      expect((await lines())[0]).toMatchObject({
        outcome: 'refused',
        reason: 'not_owner',
        role: 'maintainer',
      });
    });

    it.each([true, false])(
      'refuses a personal deck (isDefault %s) with 409 and logs personal_deck',
      async (isDefault) => {
        decksRepo.findBySlug.mockResolvedValue({ ...shared, kind: 'personal', isDefault });
        decksRepo.findDefaultForAccount.mockResolvedValue({
          ...shared,
          kind: 'personal',
          isDefault,
        });

        await expect(service.update(user, 'fam', { language: 'he' }, ctx)).rejects.toMatchObject({
          status: 409,
          type: '/problems/personal-deck',
        });
        expect(decksRepo.update).not.toHaveBeenCalled();
        expect((await lines())[0]).toMatchObject({
          outcome: 'refused',
          reason: 'personal_deck',
        });
      },
    );

    it('lists only the changed field names for other settings and never the name', async () => {
      await service.update(user, 'fam', { name: 'Fam 2', isPublic: true, slug: 'fam' }, ctx);

      const [line] = await lines();
      expect(line).toMatchObject({ outcome: 'updated', changes: ['name', 'isPublic'] });
      expect(line).not.toHaveProperty('language');
      expect(JSON.stringify(line)).not.toContain('Fam 2');
    });

    it('logs nothing when nothing changed', async () => {
      await service.update(user, 'fam', { language: 'en', name: 'Fam' }, ctx);

      expect(await lines()).toEqual([]);
    });
  });
});
