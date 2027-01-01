import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '../errors/http-errors';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { createMembershipsService } from './memberships.service';

const DAY = 86_400_000;

const NOW = new Date('2026-01-10T12:00:00.000Z');
const UUID = '11111111-1111-4111-8111-111111111111';
const CTX = { requestId: 'req-1' };

const caller = {
  id: 'caller',
  accountId: 'acc-owner',
  email: 'o@x.co',
  displayName: 'Olga',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};
const deck = { id: UUID, slug: 'family', name: 'Family Deck', ownerAccountId: 'acc-owner' };
const invitee = {
  id: 'inv',
  accountId: 'acc-inv',
  email: 'new@x.co',
  displayName: 'new',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};

const membershipRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'm1',
    deckId: UUID,
    userId: 'inv',
    role: 'reader',
    invitedAt: NOW,
    acceptedAt: null,
    ...overrides,
  }) as any;

describe('createMembershipsService', () => {
  let decks: any;
  let memberships: any;
  let magicLinks: any;
  let users: any;
  let usersService: any;
  let mailer: any;
  let decisions: any;
  let rateLimits: any;
  let deckInvites: any;
  let inviteDecisions: any;
  let tx: any;
  let deps: any;
  let service: ReturnType<typeof createMembershipsService>;

  beforeEach(() => {
    decks = { findById: vi.fn().mockResolvedValue(deck), findBySlug: vi.fn() };
    memberships = {
      findActive: vi.fn().mockResolvedValue(null),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
      listByDeck: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      reinvite: vi.fn(),
      softDelete: vi.fn(),
    };
    magicLinks = { create: vi.fn(), expireUnusedForMembership: vi.fn() };
    users = { listByAccount: vi.fn().mockResolvedValue([]), findById: vi.fn() };
    usersService = {
      register: vi.fn().mockResolvedValue({ user: invitee, created: true }),
    };
    mailer = { send: vi.fn().mockResolvedValue(undefined) };
    decisions = { record: vi.fn() };
    rateLimits = { check: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }) };

    tx = { tx: true };
    deckInvites = {
      listForDeck: vi.fn().mockResolvedValue([]),
      cancel: vi.fn(),
      upsert: vi.fn().mockResolvedValue({
        invite: { id: 'di1', role: 'editor', invitedAt: NOW, expiresAt: NOW },
        wasExpired: false,
      }),
    };
    inviteDecisions = { record: vi.fn() };
    users.findByEmail = vi.fn().mockResolvedValue(null);
    users.lockAddress = vi.fn().mockResolvedValue(undefined);
    magicLinks.expireUnusedForDeckInvite = vi.fn();

    deps = {
      recentStep: { forDeck: () => {} },
      env: { API_URL: 'https://api.test', INVITE_TTL_DAYS: 7, MEMBER_INVITE_TTL_DAYS: 14 },
      deckInvites,
      waitlist: { detachDeckInvite: vi.fn() },
      inviteDecisions,
      transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
      now: () => NOW,
      mailer,
      decks,
      memberships,
      magicLinks,
      users,
      usersService,
      summaries: {
        summaries: async (ids: string[]) =>
          new Map(
            ids.map((id) => [
              id,
              {
                id,
                name: null,
                username: id === 'inv' ? 'newbie' : null,
                initials: id === 'inv' ? 'N' : 'O',
                photo: null,
              },
            ]),
          ),
      },
      logHash: (k: string, v: string) => `${k}:${v}`,
      decisions,
      rateLimits,
      lookupRatePerHour: 30,
    };
    service = createMembershipsService(deps);
  });

  describe('list', () => {
    it('puts implicit owners first, then membership rows', async () => {
      users.listByAccount.mockResolvedValue([caller]);
      memberships.listByDeck.mockResolvedValue([
        { membership: membershipRow({ role: 'editor' }), user: invitee },
      ]);

      const result = await service.list(caller, UUID);

      expect(result.map((m) => [m.userId, m.role, m.implicit])).toEqual([
        ['caller', 'owner', true],
        ['inv', 'editor', false],
      ]);
      expect(result[0]).toMatchObject({ invitedAt: null, acceptedAt: null });
      expect(result[1].invitedAt).toBe(NOW.toISOString());
      expect(result[0]).toMatchObject({ username: null, initials: 'O', photo: null });
      expect(result[1]).toMatchObject({ username: 'newbie', initials: 'N', photo: null });
    });

    it('answers email null on every row: the viewer, the implicit owner and members (FR-001)', async () => {
      users.listByAccount.mockResolvedValue([caller]);
      memberships.listByDeck.mockResolvedValue([
        { membership: membershipRow({ role: 'editor' }), user: invitee },
      ]);

      const other = await service.list(caller, UUID);
      expect(other.map((m) => m.email)).toEqual([null, null]);

      // the viewer's own row is null too
      const self = await service.list({ ...caller, id: 'inv' }, UUID);
      expect(self.map((m) => m.email)).toEqual([null, null]);
    });

    describe('per-viewer rules (D461-D463)', () => {
      const pendingRow = (o: Record<string, unknown> = {}) => ({
        membership: membershipRow({ invitedBy: 'caller', invitedByEmail: true, ...o }),
        user: invitee,
      });
      const listFor = async (viewer: any, rows: any[], owners: any[] = [caller]) => {
        users.listByAccount.mockResolvedValue(owners);
        memberships.listByDeck.mockResolvedValue(rows);
        return service.list(viewer, UUID);
      };
      const pending = (r: any[]) => r.find((m) => m.userId === 'inv');

      it('shows the address only to the inviter of a pending typed invite', async () => {
        expect(pending(await listFor(caller, [pendingRow()])).email).toBe('new@x.co');
        // another owner is not the inviter
        const other = { ...caller, id: 'owner2' };
        expect(pending(await listFor(other, [pendingRow()], [caller, other])).email).toBeNull();
        // typed by username, or accepted: no address even for the inviter
        expect(
          pending(await listFor(caller, [pendingRow({ invitedByEmail: false })])).email,
        ).toBeNull();
        expect(pending(await listFor(caller, [pendingRow({ acceptedAt: NOW })])).email).toBeNull();
      });

      it('makes a pending typed row anonymous for every viewer, the inviter included', async () => {
        const other = { ...caller, id: 'owner2' };
        for (const viewer of [caller, other]) {
          const row = pending(await listFor(viewer, [pendingRow()], [caller, other]));
          expect(row).toMatchObject({
            displayName: 'Member',
            username: null,
            initials: '',
            photo: null,
          });
        }
        // a pending username invite keeps its summary
        expect(
          pending(await listFor(caller, [pendingRow({ invitedByEmail: false })])),
        ).toMatchObject({ username: 'newbie', initials: 'N' });
      });

      it('sets invitedBy on pending rows for viewers with member.invite, from the list', async () => {
        const row = pending(await listFor(caller, [pendingRow()]));
        expect(row.invitedBy).toBe('Olga');
        // accepted rows and implicit owners: null
        const rows = await listFor(caller, [pendingRow({ acceptedAt: NOW })]);
        expect(rows.map((m) => m.invitedBy)).toEqual([null, null]);
      });

      it('names the inviter "Member" when absent from the list or invitedBy is null', async () => {
        expect(pending(await listFor(caller, [pendingRow({ invitedBy: 'gone' })])).invitedBy).toBe(
          'Member',
        );
        expect(pending(await listFor(caller, [pendingRow({ invitedBy: null })])).invitedBy).toBe(
          'Member',
        );
      });

      it('leaves invitedBy null for viewers without member.invite', async () => {
        const reader = {
          id: 'rdr',
          accountId: 'acc-r',
          email: 'r@x.co',
          displayName: 'Rae',
          secondStepAt: new Date(),
          hasMethod: true,
          stepPassed: true,
        };
        memberships.findActive.mockResolvedValue(
          membershipRow({ userId: 'rdr', acceptedAt: NOW, role: 'reader' }),
        );
        const rows = [
          pendingRow(),
          { membership: membershipRow({ id: 'm2', userId: 'rdr', acceptedAt: NOW }), user: reader },
        ];
        const result = await listFor(reader, rows);
        expect(pending(result).invitedBy).toBeNull();
      });
    });
  });

  describe('changeRole', () => {
    it('answers email null', async () => {
      // no username on the target, so only the new rule can null the address
      users.findById.mockResolvedValue({ ...invitee, id: 'plain' });
      memberships.findActive.mockResolvedValue(membershipRow({ userId: 'plain', acceptedAt: NOW }));
      memberships.updateRole = vi
        .fn()
        .mockResolvedValue(membershipRow({ acceptedAt: NOW, role: 'editor' }));

      const result = await service.changeRole(caller, UUID, 'plain', 'editor');

      expect(result.email).toBeNull();
    });
  });

  describe('remove', () => {
    it('rejects removing yourself with 400', async () => {
      const err = await service.remove(caller, UUID, 'caller', { requestId: 'r1' }).catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(400);
    });

    it('rejects removing a user of the owner account with 400', async () => {
      users.findById.mockResolvedValue({ ...invitee, accountId: 'acc-owner' });
      const err = await service.remove(caller, UUID, 'inv', { requestId: 'r1' }).catch((e) => e);
      expect(err.status).toBe(400);
      expect(memberships.softDelete).not.toHaveBeenCalled();
    });

    it('404s when there is no active membership', async () => {
      users.findById.mockResolvedValue(invitee);
      const err = await service.remove(caller, UUID, 'inv', { requestId: 'r1' }).catch((e) => e);
      expect(err.status).toBe(404);
    });

    it('soft-deletes an existing membership', async () => {
      users.findById.mockResolvedValue(invitee);
      memberships.findActive.mockResolvedValue(membershipRow());
      await service.remove(caller, UUID, 'inv', { requestId: 'r1' });
      expect(memberships.softDelete).toHaveBeenCalledWith('m1', NOW);
    });
  });

  describe('invite', () => {
    const input = { email: 'new@x.co', role: 'editor' as const };

    it("409s inviting into the caller's personal deck (Phase 3B) before creating users", async () => {
      decks.findById.mockResolvedValue({ ...deck, isDefault: true, kind: 'personal' });
      const err = await service.invite(caller, UUID, input, CTX).catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err).toMatchObject({ status: 409, type: '/problems/personal-deck' });
      expect(usersService.register).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('rejects inviting yourself with 400', async () => {
      users.findByEmail.mockResolvedValue(caller);
      const err = await service.invite(caller, UUID, input, CTX).catch((e) => e);
      expect(err.status).toBe(400);
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('rejects users of the owner account with 400', async () => {
      users.findByEmail.mockResolvedValue({ ...invitee, accountId: 'acc-owner' });
      const err = await service.invite(caller, UUID, input, CTX).catch((e) => e);
      expect(err.status).toBe(400);
    });

    it("passes the inviter's chain-built name to the mail", async () => {
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));
      await service.invite({ ...caller, displayName: 'Member' }, UUID, input, CTX);
      expect(mailer.send.mock.calls[0][0].subject).toBe(
        'A Gobbit member invited you to Family Deck on Gobbit',
      );
      mailer.send.mockClear();
      await service.invite(caller, UUID, input, CTX);
      expect(mailer.send.mock.calls[0][0].subject).toBe(
        'Olga invited you to Family Deck on Gobbit',
      );
    });

    it('mails a Hebrew deck in Hebrew, naming the role by its Hebrew label (D497)', async () => {
      decks.findById.mockResolvedValue({ ...deck, language: 'he' });
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));
      await service.invite(caller, UUID, input, CTX);
      const mail = mailer.send.mock.calls[0][0];
      expect(mail.text).toMatch(/\p{Script=Hebrew}/u);
      expect(mail.text).toContain(ROLE_COPY.he.labels.editor.label);
      expect(mail.text).not.toContain('"editor"');
      expect(mail.html).toContain('lang="he"');
      expect(mail.html).toContain('dir="rtl"');
    });

    it('keeps the English mail byte-identical for an English deck (FR-009)', async () => {
      decks.findById.mockResolvedValue({ ...deck, language: 'en' });
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));
      await service.invite(caller, UUID, input, CTX);
      const mail = mailer.send.mock.calls[0][0];
      expect(mail.subject).toBe('Olga invited you to Family Deck on Gobbit');
      expect(mail.text).toContain('with the role "editor".');
      expect(mail.html).toContain('<strong>editor</strong>');
    });

    it('invites by username: mail goes to the member, the DTO carries no new email field', async () => {
      users.findByUsername = vi.fn().mockResolvedValue({ ...invitee, username: 'newbie' });
      users.findByEmail.mockResolvedValue(invitee);
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));

      const result = await service.invite(
        caller,
        UUID,
        { username: 'NewBie', role: 'editor' },
        CTX,
      );

      expect(users.findByUsername).toHaveBeenCalledWith('newbie');
      expect(mailer.send.mock.calls[0][0].to).toBe('new@x.co');
      expect(result.member.email).toBeNull();
      expect(result.member.userId).toBe('inv');
      expect(result.created).toBe(true);
    });

    it('404s an unknown username and records the miss with a hash only', async () => {
      users.findByUsername = vi.fn().mockResolvedValue(null);
      const err = await service
        .invite(caller, UUID, { username: 'ghost', role: 'reader' }, CTX)
        .catch((e) => e);
      expect(err).toMatchObject({ status: 404, detail: 'Member not found' });
      expect(decisions.record).toHaveBeenCalledWith('profile.lookup', {
        outcome: 'not_found',
        kind: 'username',
        queryHash: 'username:ghost',
        requestId: 'req-1',
        userId: 'caller',
      });
      expect(usersService.register).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('counts a username invite against the lookup budget; over it: 429, decision, no mail', async () => {
      users.findByUsername = vi.fn().mockResolvedValue({ ...invitee, username: 'newbie' });
      memberships.create.mockResolvedValue(membershipRow());
      await service.invite(caller, UUID, { username: 'newbie', role: 'reader' }, CTX);
      expect(rateLimits.check).toHaveBeenCalledWith('profile-lookup:user:caller', 30);

      rateLimits.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 9 });
      mailer.send.mockClear();
      usersService.register.mockClear();
      const err = await service
        .invite(caller, UUID, { username: 'newbie', role: 'reader' }, CTX)
        .catch((e) => e);
      expect(err).toMatchObject({ status: 429 });
      expect(decisions.record).toHaveBeenCalledWith('profile.lookup', {
        outcome: 'refused',
        reason: 'rate_limited',
        kind: 'username',
        queryHash: 'username:newbie',
        requestId: 'req-1',
        userId: 'caller',
      });
      expect(usersService.register).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('never limits an invite by email', async () => {
      rateLimits.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 9 });
      memberships.create.mockResolvedValue(membershipRow());
      await service.invite(caller, UUID, input, CTX);
      expect(rateLimits.check).not.toHaveBeenCalled();
      expect(mailer.send).toHaveBeenCalled();
    });

    it('409s for an accepted member', async () => {
      users.findByEmail.mockResolvedValue(invitee);
      memberships.findActive.mockResolvedValue(membershipRow({ acceptedAt: NOW }));
      const err = await service.invite(caller, UUID, input, CTX).catch((e) => e);
      expect(err.status).toBe(409);
      expect(err.type).toBe('/problems/already-member');
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('resends for a pending member: new role, older links expired, no new membership', async () => {
      users.findByEmail.mockResolvedValue(invitee);
      memberships.findActive.mockResolvedValue(membershipRow());
      memberships.reinvite.mockResolvedValue(membershipRow({ role: 'editor' }));

      const result = await service.invite(caller, UUID, input, CTX);

      expect(result.created).toBe(false);
      expect(result.member.role).toBe('editor');
      expect(memberships.create).not.toHaveBeenCalled();
      expect(magicLinks.expireUnusedForMembership).toHaveBeenCalledWith('m1', NOW);
      expect(memberships.reinvite).toHaveBeenCalledWith('m1', {
        role: 'editor',
        invitedBy: 'caller',
        invitedByEmail: true,
        expiresAt: new Date(NOW.getTime() + 14 * DAY),
        now: NOW,
      });
      expect(magicLinks.expireUnusedForMembership.mock.invocationCallOrder[0]).toBeLessThan(
        magicLinks.create.mock.invocationCallOrder[0],
      );
      expect(mailer.send).toHaveBeenCalledTimes(1);
      expect(magicLinks.create).toHaveBeenCalledTimes(1);
    });

    it('creates a membership and sends the invite for an existing account', async () => {
      users.findByEmail.mockResolvedValue(invitee);
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));

      const result = await service.invite(caller, UUID, input, CTX);

      expect(result.created).toBe(true);
      expect(result.member).toMatchObject({ userId: 'inv', email: 'new@x.co', role: 'editor' });
      expect(memberships.create).toHaveBeenCalledWith({
        deckId: UUID,
        userId: 'inv',
        role: 'editor',
        invitedBy: 'caller',
        invitedByEmail: true,
        expiresAt: new Date(NOW.getTime() + 14 * DAY),
        now: NOW,
      });
      expect(magicLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          purpose: 'invite',
          membershipId: 'm1',
          next: '/d/family',
          expiresAt: new Date(NOW.getTime() + 14 * DAY),
        }),
      );

      const mail = mailer.send.mock.calls[0][0];
      expect(mail.to).toBe('new@x.co');
      expect(mail.text).toContain('Family Deck');
      expect(mail.text).toContain('https://api.test/auth/callback?token=');
    });
  });

  describe('invite: address with no account, existing account (055)', () => {
    const input = { email: 'new@x.co', role: 'editor' as const };
    const sendEvents = () =>
      inviteDecisions.record.mock.calls.filter((c: any[]) => c[0] === 'deck_invite.send');

    it('upserts a deck invite and never registers', async () => {
      await service.invite(caller, UUID, input, CTX);

      expect(usersService.register).not.toHaveBeenCalled();
      expect(memberships.create).not.toHaveBeenCalled();
      expect(deckInvites.upsert).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          deckId: UUID,
          email: 'new@x.co',
          role: 'editor',
          invitedBy: 'caller',
          invitedByEmail: true,
          expiresAt: new Date(NOW.getTime() + 7 * DAY),
        }),
      );
      expect(mailer.send).toHaveBeenCalledTimes(1);
    });

    it('gives an existing account a membership that expires after MEMBER_INVITE_TTL_DAYS', async () => {
      users.findByEmail.mockResolvedValue(invitee);
      memberships.create.mockResolvedValue(membershipRow({ role: 'editor' }));

      await service.invite(caller, UUID, input, CTX);

      expect(deckInvites.upsert).not.toHaveBeenCalled();
      expect(memberships.create).toHaveBeenCalledWith(
        expect.objectContaining({ expiresAt: new Date(NOW.getTime() + 14 * DAY) }),
      );
      expect(magicLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ expiresAt: new Date(NOW.getTime() + 14 * DAY) }),
      );
    });

    it('records sent for a new address invite, without the address', async () => {
      await service.invite(caller, UUID, input, CTX);

      expect(sendEvents()).toEqual([
        [
          'deck_invite.send',
          expect.objectContaining({
            outcome: 'sent',
            reason: 'address',
            requestId: 'req-1',
            deckId: UUID,
            inviteId: 'di1',
            actorId: 'caller',
            role: 'editor',
          }),
        ],
      ]);
    });

    it('records resent with wasExpired when the invite had lapsed', async () => {
      deckInvites.upsert.mockResolvedValue({
        invite: { id: 'di1', role: 'editor', invitedAt: NOW, expiresAt: NOW },
        wasExpired: true,
      });
      await service.invite(caller, UUID, input, CTX);

      expect(sendEvents()[0][1]).toMatchObject({
        outcome: 'resent',
        reason: 'address',
        wasExpired: true,
      });
    });

    it('records resent for a pending existing account, with the account reason', async () => {
      users.findByEmail.mockResolvedValue(invitee);
      memberships.findActive.mockResolvedValue(membershipRow({ expiresAt: new Date(0) }));
      memberships.reinvite.mockResolvedValue(membershipRow({ role: 'editor' }));
      await service.invite(caller, UUID, input, CTX);

      expect(sendEvents()[0][1]).toMatchObject({
        outcome: 'resent',
        reason: 'account',
        membershipId: 'm1',
        wasExpired: true,
      });
    });

    it.each([
      [
        'already_member',
        async () => {
          users.findByEmail.mockResolvedValue(invitee);
          memberships.findActive.mockResolvedValue(membershipRow({ acceptedAt: NOW }));
        },
      ],
      [
        'own_address',
        async () => {
          users.findByEmail.mockResolvedValue(caller);
        },
      ],
      [
        'personal_deck',
        async () => {
          decks.findById.mockResolvedValue({ ...deck, isDefault: true, kind: 'personal' });
        },
      ],
    ])('records refused %s', async (reason, arrange) => {
      await arrange();
      await service.invite(caller, UUID, input, CTX).catch(() => {});

      expect(sendEvents()).toHaveLength(1);
      expect(sendEvents()[0][1]).toMatchObject({
        outcome: 'refused',
        reason,
        requestId: 'req-1',
        actorId: 'caller',
      });
      expect(deckInvites.upsert).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
    });

    it('puts no address in any event', async () => {
      const hashing = createMembershipsService({ ...deps, logHash: (k: string) => `hash-${k}` });
      await hashing.invite(caller, UUID, input, CTX);
      users.findByEmail.mockResolvedValue(caller);
      await hashing.invite(caller, UUID, input, CTX).catch(() => {});

      const logged = JSON.stringify(inviteDecisions.record.mock.calls);
      expect(logged).not.toContain('new@x.co');
      expect(logged).not.toContain('o@x.co');
      expect(sendEvents()[0][1]).toMatchObject({ emailHash: 'hash-email' });
    });
  });
});
