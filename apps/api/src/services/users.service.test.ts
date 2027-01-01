import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { RegistrationMode } from '@gobbit/shared/auth';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import { createLogHash } from '../lib/log-hash';
import type { AuthDecisions } from './auth.events';
import type { OwnDeckNoteDecisions } from './own-deck-note.events';
import {
  createUsersService,
  displayNameFromEmail,
  normalizeEmail,
  AccountClosed,
  RegistrationClosed,
} from './users.service';

const user = {
  id: 'u1',
  accountId: 'a1',
  email: 'jane@example.com',
  displayName: 'jane',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Jane@Example.COM \n')).toBe('jane@example.com');
  });
});

describe('displayNameFromEmail', () => {
  it('uses the local part', () => {
    expect(displayNameFromEmail('jane@example.com')).toBe('jane');
  });

  it('falls back to the full address when the local part is empty', () => {
    expect(displayNameFromEmail('@example.com')).toBe('@example.com');
  });
});

describe('createUsersService', () => {
  let repo: any;
  let decksRepo: any;
  let deckInvitesRepo: any;
  let waitlistRepo: any;
  const tx = { tx: true };
  let service: ReturnType<typeof createUsersService>;
  let capture: ReturnType<typeof captureLogger>;

  const build = (mode: RegistrationMode) =>
    createUsersService({
      users: repo,
      decks: decksRepo,
      deckInvites: deckInvitesRepo,
      waitlist: waitlistRepo,
      mode,
      logHash: createLogHash('k'.repeat(32)),
      decisions: decisionLogger<AuthDecisions & OwnDeckNoteDecisions>('users', {
        parent: capture.logger,
      }),
    });

  beforeEach(() => {
    repo = {
      findByEmail: vi.fn(),
      findClosedByEmail: vi.fn().mockResolvedValue(null),
      createWithAccount: vi.fn(),
      lockAddress: vi.fn().mockResolvedValue(undefined),
      transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    deckInvitesRepo = { convertForAddress: vi.fn().mockResolvedValue([]) };
    waitlistRepo = { markRegistered: vi.fn().mockResolvedValue(null) };
    decksRepo = { ensureDefault: vi.fn() };
    capture = captureLogger();
    service = build('waitlist');
  });

  it('findByEmail normalizes its input', async () => {
    repo.findByEmail.mockResolvedValue(user);
    await service.findByEmail(' Jane@Example.com ');
    expect(repo.findByEmail).toHaveBeenCalledWith('jane@example.com');
  });

  describe('closeOwnDeckNote (057, D541)', () => {
    const actor = { user, via: 'session' as const, requestId: 'req-1' };

    it.each([
      [true, 'opened', 'opened'],
      [true, 'dismissed', 'dismissed'],
      [false, 'opened', 'already_done'],
      [false, 'dismissed', 'already_done'],
    ] as const)('changed=%s action=%s records %s', async (changed, action, outcome) => {
      repo.markOwnDeckNoteDone = vi.fn().mockResolvedValue(changed);
      await service.closeOwnDeckNote(actor, action);
      expect(repo.markOwnDeckNoteDone).toHaveBeenCalledWith('u1');
      await capture.flush();
      expectDecision(capture.lines, 'me.own_deck_note', { outcome });
    });
  });

  describe('setReaderLanguage (061, D586)', () => {
    const actor = { user, via: 'session' as const, requestId: 'req-1' };

    it.each([
      [true, 'he', 'changed', 'own_choice'],
      [false, 'en', 'unchanged', undefined],
    ] as const)('changed=%s records %s as %s', async (changed, language, outcome, reason) => {
      repo.setReaderLanguage = vi.fn().mockResolvedValue(changed);

      await service.setReaderLanguage(actor, language);

      expect(repo.setReaderLanguage).toHaveBeenCalledWith('u1', language);
      await capture.flush();
      const line = expectDecision(capture.lines, 'me.reader_language', { outcome, reason });
      expect(line).toMatchObject({ userId: 'u1', requestId: 'req-1', language });
      expect(JSON.stringify(line)).not.toContain(user.email);
    });
  });

  describe('adoptInviteLanguage (061, D587)', () => {
    it.each([
      [true, 'set'],
      [false, 'kept'],
    ])(
      'row changed=%s returns %s on the transaction repo, recording nothing',
      async (changed, outcome) => {
        const r = { users: { adoptIfUnset: vi.fn().mockResolvedValue(changed) } };

        await expect(service.adoptInviteLanguage(r, 'u1')).resolves.toBe(outcome);

        expect(r.users.adoptIfUnset).toHaveBeenCalledWith('u1');
        await capture.flush();
        expect(capture.lines).toEqual([]);
      },
    );
  });

  describe('recordLanguageAdopted (061, D587)', () => {
    const fields = { userId: 'u1', deckId: 'd1', requestId: 'req-1' };

    it.each([
      ['set', 'membership_invite', 'membership_invite'],
      ['set', 'deck_invite', 'deck_invite'],
      ['set', 'waitlist_invite', 'waitlist_invite'],
      ['set', 'link_invite', 'link_invite'],
      ['kept', 'link_invite', 'already_set'],
    ] as const)('%s through %s records reason %s', async (outcome, door, reason) => {
      service.recordLanguageAdopted(outcome, { ...fields, door });

      await capture.flush();
      expect(
        expectDecision(capture.lines, 'users.reader_language_adopted', { outcome, reason }),
      ).toMatchObject(fields);
    });
  });

  describe('register method (058, T036)', () => {
    const created = () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user });
      waitlistRepo.markRegistered.mockResolvedValue('w1');
    };
    const register = (ctx: { method?: 'mail' | 'google' }) =>
      service.register('jane@example.com', 'waitlist_invite', { requestId: 'r1', ...ctx });

    it.each<[string, { method?: 'mail' | 'google' }, string]>([
      ['defaults to mail', {}, 'mail'],
      ['records google', { method: 'google' }, 'google'],
    ])('%s on users.register and waitlist.registered', async (_n, ctx, method) => {
      created();
      await register(ctx);
      await capture.flush();
      expectDecision(capture.lines, 'users.register', { outcome: 'created' });
      expect(
        capture.lines.find((l) => l.event === 'users.register' && l.outcome === 'created'),
      ).toMatchObject({ method });
      expect(
        capture.lines.find((l) => l.event === 'waitlist.registered' && l.outcome === 'registered'),
      ).toMatchObject({ method });
    });

    it('records the method on the existing outcome too', async () => {
      repo.findByEmail.mockResolvedValue(user);
      await register({ method: 'google' });
      await capture.flush();
      expect(
        capture.lines.find((l) => l.event === 'users.register' && l.outcome === 'existing'),
      ).toMatchObject({ method: 'google' });
    });
  });

  describe('ensurePersonalDeck', () => {
    it('ensures the default deck for the user account with the default name', async () => {
      const deck = { id: 'd1', isDefault: true };
      decksRepo.ensureDefault.mockResolvedValue(deck);

      await expect(service.ensurePersonalDeck(user)).resolves.toBe(deck);
      expect(decksRepo.ensureDefault).toHaveBeenCalledWith({
        accountId: 'a1',
        name: 'My deck',
      });
    });

    it('propagates repository failures so the sign-in can roll back', async () => {
      decksRepo.ensureDefault.mockRejectedValue(new Error('could not be ensured'));

      await expect(service.ensurePersonalDeck(user)).rejects.toThrow('could not be ensured');
    });
  });

  it('findExisting normalizes and never creates', async () => {
    repo.findByEmail.mockResolvedValue(null);
    await expect(service.findExisting(' Jane@Example.com ')).resolves.toBeNull();
    expect(repo.findByEmail).toHaveBeenCalledWith('jane@example.com');
    expect(repo.createWithAccount).not.toHaveBeenCalled();
  });

  describe('register takes the address off the waitlist (FR-018)', () => {
    const ctx = { requestId: 'req-1' };

    it.each([
      ['deck_invite', 'waitlist', 'inviter-1', true],
      ['open_sign_in', 'open', undefined, true],
      ['waitlist_invite', 'waitlist', 'admin-1', false],
    ] as const)('%s asks the repo to release: %s', async (reason, mode, actorId, release) => {
      const svc = build(mode);
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: 'w1' });

      await svc.register(' Jane@Example.com ', reason, { ...ctx, actorId });

      expect(repo.createWithAccount).toHaveBeenCalledWith(
        expect.objectContaining({ releaseWaitlist: release }),
        tx,
      );
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'waitlist.registered', { outcome: 'removed' }),
      ).toMatchObject({ entryId: 'w1', userId: 'u1', via: reason, requestId: 'req-1' });
    });

    it('marks an invited entry registered with the door as via (D511)', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });
      waitlistRepo.markRegistered.mockResolvedValue('w2');

      await service.register('Jane@example.com', 'link_invite', ctx);

      expect(waitlistRepo.markRegistered).toHaveBeenCalledWith(tx, {
        email: 'jane@example.com',
        now: expect.any(Date),
      });
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'waitlist.registered', { outcome: 'registered' }),
      ).toMatchObject({ entryId: 'w2', userId: 'u1', via: 'link_invite' });
    });

    it('logs nothing when no entry was removed', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });

      await service.register('jane@example.com', 'deck_invite', ctx);

      await capture.flush();
      expect(capture.lines.some((l: any) => l.event === 'waitlist.registered')).toBe(false);
    });
  });

  describe('register (D222, D241)', () => {
    const ctx = { requestId: 'req-1' };

    it('returns an existing user without creating and records existing', async () => {
      repo.findByEmail.mockResolvedValue(user);
      await expect(service.register('JANE@example.com', 'open_sign_in', ctx)).resolves.toEqual({
        user,
        created: false,
      });
      expect(repo.createWithAccount).not.toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'users.register', { outcome: 'existing' }),
      ).toMatchObject({ userId: 'u1', via: 'open_sign_in', requestId: 'req-1' });
    });

    it.each([
      ['deck_invite', 'waitlist', 'inviter-1'],
      ['waitlist_invite', 'waitlist', 'admin-1'],
      ['link_invite', 'waitlist', 'inviter-1'],
      ['deck_invite', 'open', 'inviter-1'],
      ['waitlist_invite', 'open', 'admin-1'],
      ['open_sign_in', 'open', undefined],
    ] as const)('creates for %s in %s mode', async (reason, mode, actorId) => {
      const svc = build(mode);
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });

      await expect(
        svc.register(' Jane@Example.com ', reason, { ...ctx, actorId }),
      ).resolves.toEqual({ user, created: true });
      expect(repo.createWithAccount).toHaveBeenCalledWith(
        {
          email: 'jane@example.com',
          displayName: 'jane',
          via: reason,
          by: actorId ?? null,
          releaseWaitlist: reason !== 'waitlist_invite',
        },
        tx,
      );
      await capture.flush();
      const line = expectDecision(capture.lines, 'users.register', { outcome: 'created' });
      expect(line).toMatchObject({ userId: 'u1', via: reason, emailHash: expect.any(String) });
      expect(line.actorId).toBe(actorId);
    });

    it('refuses a closed address with AccountClosed and records it (D572)', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.findClosedByEmail.mockResolvedValue({ id: 'u9' });

      await expect(service.register('jane@example.com', 'deck_invite', ctx)).rejects.toBeInstanceOf(
        AccountClosed,
      );
      expect(repo.createWithAccount).not.toHaveBeenCalled();
      await capture.flush();
      const line = expectDecision(capture.lines, 'users.register', {
        outcome: 'refused',
        reason: 'account_closed',
      });
      expect(line.emailHash).toEqual(expect.any(String));
      expect(JSON.stringify(line)).not.toContain('jane@example.com');
    });

    it('refuses open_sign_in in waitlist mode without creating', async () => {
      repo.findByEmail.mockResolvedValue(null);

      await expect(
        service.register('jane@example.com', 'open_sign_in', ctx),
      ).rejects.toBeInstanceOf(RegistrationClosed);
      expect(repo.createWithAccount).not.toHaveBeenCalled();
      await capture.flush();
      const line = expectDecision(capture.lines, 'users.register', {
        outcome: 'refused',
        reason: 'registration_closed',
      });
      expect(line).toMatchObject({ via: 'open_sign_in', requestId: 'req-1' });
      expect(JSON.stringify(capture.lines)).not.toContain('jane@example.com');
    });

    it('takes the address lock on the lowercased address before creating', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });

      await service.register(' Jane@Example.com ', 'deck_invite', ctx);

      expect(repo.lockAddress).toHaveBeenCalledWith(tx, 'jane@example.com');
      expect(repo.lockAddress.mock.invocationCallOrder[0]).toBeLessThan(
        repo.createWithAccount.mock.invocationCallOrder[0],
      );
    });

    it('converts waiting invites once for a created user and records each outcome', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });
      deckInvitesRepo.convertForAddress.mockResolvedValue([
        { inviteId: 'i1', membershipId: 'm1', outcome: 'converted' },
        { inviteId: 'i2', membershipId: null, outcome: 'skipped', reason: 'already_member' },
      ]);

      await service.register('jane@example.com', 'deck_invite', ctx);

      expect(deckInvitesRepo.convertForAddress).toHaveBeenCalledTimes(1);
      expect(deckInvitesRepo.convertForAddress).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ email: 'jane@example.com', userId: 'u1' }),
      );
      await capture.flush();
      const lines = capture.lines.filter((l: any) => l.event === 'deck_invite.convert');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({
        outcome: 'converted',
        inviteId: 'i1',
        membershipId: 'm1',
        userId: 'u1',
        requestId: 'req-1',
      });
      expect(lines[1]).toMatchObject({
        outcome: 'skipped',
        reason: 'already_member',
        inviteId: 'i2',
      });
      expect(JSON.stringify(lines)).not.toContain('jane@example.com');
    });

    it('converts nothing for an existing user', async () => {
      repo.findByEmail.mockResolvedValue(user);

      await service.register('jane@example.com', 'deck_invite', ctx);

      expect(deckInvitesRepo.convertForAddress).not.toHaveBeenCalled();
    });

    it('accepts link_invite in waitlist mode and still refuses open_sign_in', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockResolvedValue({ user, waitlistEntryId: null });
      await expect(
        service.register('jane@example.com', 'link_invite', { ...ctx, actorId: 'o1' }),
      ).resolves.toMatchObject({ created: true });
      await expect(
        service.register('jane@example.com', 'open_sign_in', ctx),
      ).rejects.toBeInstanceOf(RegistrationClosed);
    });

    it('falls back to the winner on a unique violation race', async () => {
      repo.findByEmail.mockResolvedValueOnce(null).mockResolvedValueOnce(user);
      repo.createWithAccount.mockRejectedValue({ code: '23505' });

      await expect(service.register('jane@example.com', 'deck_invite', ctx)).resolves.toEqual({
        user,
        created: false,
      });
    });

    it('detects a unique violation on the error cause', async () => {
      repo.findByEmail.mockResolvedValueOnce(null).mockResolvedValueOnce(user);
      repo.createWithAccount.mockRejectedValue(new Error('x', { cause: { code: '23505' } }));

      const result = await service.register('jane@example.com', 'deck_invite', ctx);
      expect(result.created).toBe(false);
    });

    it('rethrows other errors', async () => {
      repo.findByEmail.mockResolvedValue(null);
      repo.createWithAccount.mockRejectedValue(new Error('boom'));
      await expect(service.register('jane@example.com', 'deck_invite', ctx)).rejects.toThrow(
        'boom',
      );
    });
  });
});
