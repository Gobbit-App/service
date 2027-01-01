import { describe, expect, it, vi } from 'vitest';
import type { WaitlistEntryRow } from '@gobbit/db';
import { decodeCursor, encodeCursor, type AdminWaitlistQuery } from '@gobbit/shared';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import { hashToken } from '../lib/tokens';
import { HttpError, WAITLIST_PROBLEMS } from '../errors/http-errors';
import type { PlatformAdmin } from '../access/platform-admin';
import type { AdminListRow, NewWaitlistEvent } from '../repositories/waitlist.repo';
import { createWaitlistAdminService, toAdminEntry } from './waitlist-admin.service';
import {
  WAITLIST_ADMIN_DECISION_LEVELS,
  type WaitlistAdminDecisions,
} from './waitlist-admin.events';

const NOW = new Date('2026-10-28T09:00:00.000Z');
const DAY_MS = 86_400_000;
const ID = '00000000-0000-4000-8000-000000000001';
const ADMIN: PlatformAdmin = {
  id: '00000000-0000-4000-8000-0000000000aa',
  accountId: 'acc-admin',
  email: 'admin@example.test',
  displayName: 'Admin',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
  platformAdmin: true,
};

function entry(v: Partial<WaitlistEntryRow> = {}): WaitlistEntryRow {
  return {
    id: ID,
    email: 'parent@example.test',
    kind: 'family',
    note: null,
    source: 'landing',
    utmSource: null,
    status: 'confirmed',
    confirmTokenHash: 'h',
    confirmExpiresAt: NOW,
    confirmedAt: new Date(NOW.getTime() - DAY_MS),
    invitedAt: null,
    invitedBy: null,
    userId: null,
    removedAt: null,
    removedBy: null,
    createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    updatedAt: NOW,
    ...v,
  } as WaitlistEntryRow;
}

function setup(opts: { seed?: WaitlistEntryRow | null; mailFails?: boolean } = {}) {
  const capture = captureLogger();
  let row: WaitlistEntryRow | null = opts.seed === undefined ? entry() : opts.seed;
  const events: (NewWaitlistEvent & { inTx: boolean })[] = [];
  const links: { email: string; tokenHash: string; purpose: string; expiresAt: Date }[] = [];
  let inTx = false;
  const mailsInTx: boolean[] = [];

  const register = vi.fn(async (email: string) => ({
    user: { id: 'u-new', accountId: 'a', email, displayName: 'p' },
    created: true,
  }));
  const tx = {
    waitlist: {
      lockById: vi.fn(async (id: string) => (row && row.id === id ? row : null)),
      renewInvite: vi.fn(async () => {}),
      markInvited: vi.fn(async (r: { invitedBy: string; now: Date }) => {
        if (!row || row.status !== 'confirmed') return null;
        row = {
          ...row,
          status: 'invited',
          invitedAt: r.now,
          invitedBy: r.invitedBy,
        };
        return row;
      }),
      remove: vi.fn(async (r: { removedBy: string; now: Date }) => {
        if (!row) return null;
        row = { ...row, status: 'removed', removedAt: r.now, removedBy: r.removedBy };
        return row;
      }),
      insertEvent: vi.fn(async (v: NewWaitlistEvent) => {
        events.push({ ...v, inTx });
        return {} as never;
      }),
      findForAdmin: vi.fn(async (): Promise<AdminListRow | null> =>
        row
          ? {
              ...row,
              invitedByName: row.invitedBy ? 'Admin' : null,
              deckId: null,
              deckName: null,
              inviteRole: null,
            }
          : null,
      ),
    },
    users: { findByEmail: vi.fn(async () => null) },
    decks: { findById: vi.fn() },
    deckInvites: { insertIfAbsent: vi.fn(), renew: vi.fn(), findById: vi.fn() },
    memberships: { hasLive: vi.fn() },
    magicLinks: {
      expireUnusedForWaitlistEntry: vi.fn(async () => {}),
      create: vi.fn(async (v: (typeof links)[number]) => {
        links.push(v);
        return {} as never;
      }),
    },
  };
  const send = vi.fn(async () => {
    mailsInTx.push(inTx);
    if (opts.mailFails) throw new TypeError('smtp down');
  });
  const listForAdmin = vi.fn(async (): Promise<AdminListRow[]> => []);
  const countsByStatus = vi.fn(async () => ({
    pending: 1,
    confirmed: 2,
    invited: 3,
    removed: 4,
    registered: 0,
  }));
  const service = createWaitlistAdminService({
    env: { API_URL: 'https://api.example.test', WAITLIST_INVITE_TTL_DAYS: 7 },
    now: () => NOW,
    mailer: { send },
    waitlist: { listForAdmin, countsByStatus, markMailed: vi.fn(async () => {}) },
    platformAdmins: { is: () => false },
    transaction: async (fn) => {
      inTx = true;
      try {
        return await fn(tx as never);
      } finally {
        inTx = false;
      }
    },
    decisions: decisionLogger<WaitlistAdminDecisions>('waitlist-admin', {
      parent: capture.logger,
      levels: WAITLIST_ADMIN_DECISION_LEVELS,
    }),
  });
  return {
    ...capture,
    service,
    tx,
    register,
    send,
    events,
    links,
    mailsInTx,
    listForAdmin,
    countsByStatus,
    row: () => row,
  };
}

const ctx = { requestId: 'req-1' };

async function rejection(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

describe('waitlistAdmin.invite (032)', () => {
  it('confirmed → invited: no account, writes the event and link in the tx, mails after', async () => {
    const t = setup();
    const result = await t.service.invite(ADMIN, ID, ctx);

    expect(result.first).toBe(true);
    expect(result.mailSent).toBe(true);
    expect(result.entry).toMatchObject({
      status: 'invited',
      invitedBy: { id: ADMIN.id, displayName: 'Admin' },
    });
    expect(t.register).not.toHaveBeenCalled();
    expect(t.events).toEqual([{ entryId: ID, action: 'invited', actorId: ADMIN.id, inTx: true }]);
    expect(t.links).toHaveLength(1);
    expect(t.links[0]).toMatchObject({ email: 'parent@example.test', purpose: 'sign_in' });
    expect(t.links[0].expiresAt.getTime()).toBe(NOW.getTime() + 7 * DAY_MS);
    expect(t.mailsInTx).toEqual([false]);

    const mail = (t.send.mock.calls[0] as unknown as [{ to: string; text: string }])[0];
    expect(mail.to).toBe('parent@example.test');
    const token = new URL(mail.text.match(/https:\/\/\S+/)![0]).searchParams.get('token')!;
    expect(hashToken(token)).toBe(t.links[0].tokenHash);
    expect(mail.text).toContain('https://api.example.test/auth/callback?token=');

    await t.flush();
    const line = expectDecision(t.lines, 'waitlist.admin', { outcome: 'invited' });
    expect(line).toMatchObject({ actorId: ADMIN.id, entryId: ID, mailSent: true });
    expectDecision(t.lines, 'waitlist.mail', { outcome: 'sent' });
    expect(JSON.stringify(t.lines)).not.toContain('parent@example.test');
  });

  it('invited → resend: a fresh link and an invite_resent event, status unchanged', async () => {
    const t = setup({ seed: entry({ status: 'invited', invitedAt: NOW, invitedBy: ADMIN.id }) });
    const result = await t.service.invite(ADMIN, ID, ctx);
    expect(result.first).toBe(false);
    expect(t.tx.waitlist.markInvited).not.toHaveBeenCalled();
    expect(t.events.map((e) => e.action)).toEqual(['invite_resent']);
    expect(t.links).toHaveLength(1);
    await t.flush();
    expectDecision(t.lines, 'waitlist.admin', { outcome: 'resent' });
  });

  it('a failed mail keeps the invite and answers mailSent false', async () => {
    const t = setup({ mailFails: true });
    const result = await t.service.invite(ADMIN, ID, ctx);
    expect(result.mailSent).toBe(false);
    expect(t.row()?.status).toBe('invited');
    await t.flush();
    expect(expectDecision(t.lines, 'waitlist.mail', { outcome: 'failed' })).toMatchObject({
      errorName: 'TypeError',
      level: 'error',
    });
    expect(expectDecision(t.lines, 'waitlist.admin', { outcome: 'invited' }).mailSent).toBe(false);
  });

  it.each([
    ['pending', 409, WAITLIST_PROBLEMS.notConfirmed],
    ['removed', 409, WAITLIST_PROBLEMS.removed],
  ] as const)('refuses a %s entry (%i)', async (status, code, type) => {
    const t = setup({ seed: entry({ status, removedAt: status === 'removed' ? NOW : null }) });
    const err = await rejection(t.service.invite(ADMIN, ID, ctx));
    expect(err.status).toBe(code);
    expect(err.type).toBe(type);
    expect(t.register).not.toHaveBeenCalled();
    expect(t.send).not.toHaveBeenCalled();
    await t.flush();
    expect(
      expectDecision(t.lines, 'waitlist.admin', { outcome: 'refused', reason: 'not_invitable' }),
    ).toMatchObject({
      level: 'warn',
      action: 'invite',
    });
  });

  it('refuses an unknown or malformed id with 404 and never logs the raw id', async () => {
    const t = setup({ seed: null });
    expect((await rejection(t.service.invite(ADMIN, ID, ctx))).status).toBe(404);
    expect((await rejection(t.service.invite(ADMIN, 'not-a-uuid@x', ctx))).status).toBe(404);
    expect(t.tx.waitlist.lockById).toHaveBeenCalledTimes(1);
    await t.flush();
    expectDecision(t.lines, 'waitlist.admin', { outcome: 'refused', reason: 'not_found' });
    expect(JSON.stringify(t.lines)).not.toContain('not-a-uuid');
  });
});

describe('waitlistAdmin.remove (032)', () => {
  it.each(['pending', 'confirmed'] as const)(
    'removes a %s entry with its event in the tx',
    async (status) => {
      const t = setup({ seed: entry({ status }) });
      await t.service.remove(ADMIN, ID, ctx);
      expect(t.row()).toMatchObject({ status: 'removed', removedBy: ADMIN.id, removedAt: NOW });
      expect(t.events).toEqual([{ entryId: ID, action: 'removed', actorId: ADMIN.id, inTx: true }]);
      await t.flush();
      expectDecision(t.lines, 'waitlist.admin', { outcome: 'removed' });
    },
  );

  it('an already removed entry is a no-op', async () => {
    const t = setup({ seed: entry({ status: 'removed', removedAt: NOW }) });
    await t.service.remove(ADMIN, ID, ctx);
    expect(t.tx.waitlist.remove).not.toHaveBeenCalled();
    expect(t.events).toEqual([]);
    await t.flush();
    expectDecision(t.lines, 'waitlist.admin', { outcome: 'unchanged' });
  });

  it('refuses an invited entry (409) and an unknown one (404)', async () => {
    const invited = setup({ seed: entry({ status: 'invited' }) });
    const err = await rejection(invited.service.remove(ADMIN, ID, ctx));
    expect(err.status).toBe(409);
    expect(err.type).toBe(WAITLIST_PROBLEMS.invited);
    await invited.flush();
    expectDecision(invited.lines, 'waitlist.admin', { outcome: 'refused', reason: 'invited' });

    const missing = setup({ seed: null });
    expect((await rejection(missing.service.remove(ADMIN, ID, ctx))).status).toBe(404);
  });
});

describe('waitlistAdmin.list (032)', () => {
  const q: AdminWaitlistQuery = { status: 'confirmed', limit: 2 };

  it('asks for one extra row and returns a cursor on the last sort value', async () => {
    const t = setup();
    const rows = [1, 2, 3].map((i) => ({
      ...entry({
        id: `00000000-0000-4000-8000-00000000000${i}`,
        confirmedAt: new Date(NOW.getTime() - i * 1000),
      }),
      invitedByName: null,
      deckId: null,
      deckName: null,
      inviteRole: null,
    }));
    t.listForAdmin.mockResolvedValueOnce(rows);
    const page = await t.service.list(ADMIN, q, ctx);
    expect(t.listForAdmin).toHaveBeenCalledWith({
      status: 'confirmed',
      kind: undefined,
      cursor: undefined,
      limit: 3,
    });
    expect(page.items.map((i) => i.id)).toEqual([rows[0].id, rows[1].id]);
    expect(page.counts).toEqual({
      pending: 1,
      confirmed: 2,
      invited: 3,
      removed: 4,
      registered: 0,
    });
    const cursor = decodeCursor(page.nextCursor!);
    expect(cursor).toEqual({ createdAt: rows[1].confirmedAt!.toISOString(), id: rows[1].id });

    await t.flush();
    expect(expectDecision(t.lines, 'waitlist.admin_list', { outcome: 'listed' })).toMatchObject({
      actorId: ADMIN.id,
      status: 'confirmed',
      returned: 2,
      page: 'first',
    });
  });

  it('the last page has no cursor; a cursored request is logged as next', async () => {
    const t = setup();
    const first = await t.service.list(ADMIN, q, ctx);
    expect(first.nextCursor).toBeNull();
    await t.service.list(
      ADMIN,
      { ...q, kind: 'family', cursor: encodeCursor({ createdAt: NOW, id: ID }) },
      ctx,
    );
    expect(t.countsByStatus).toHaveBeenLastCalledWith('family');
    await t.flush();
    expect(t.lines.filter((l) => l.event === 'waitlist.admin_list').map((l) => l.page)).toEqual([
      'first',
      'next',
    ]);
  });
});

describe('toAdminEntry', () => {
  it('serialises dates and drops the inviter when their name is gone', () => {
    const dto = toAdminEntry({
      ...entry({ invitedBy: ADMIN.id }),
      invitedByName: null,
      deckId: null,
      deckName: null,
      inviteRole: null,
    });
    expect(dto.invitedBy).toBeNull();
    expect(dto.confirmedAt).toBe(new Date(NOW.getTime() - DAY_MS).toISOString());
    expect(dto).not.toHaveProperty('confirmTokenHash');
  });
});

// 055 PR 2 (T037), written before T041: the deps below (platformAdmins, tx.users, tx.decks,
// tx.deckInvites, tx.memberships) and `invite(admin, id, ctx, body)` are the shape T041 is
// expected to take; rename here if it lands differently.
const DECK = { id: '00000000-0000-4000-8000-0000000000d1', kind: 'communal', deletedAt: null };
type Skip = 'already_invited' | 'already_member' | 'account_exists' | 'admin_address';

function setupDeck(
  o: {
    seed?: WaitlistEntryRow;
    deck?: Record<string, unknown> | null;
    account?: boolean;
    adminAddress?: boolean;
    invited?: boolean;
    member?: boolean;
    openInvite?: { expiresAt: Date; cancelledAt?: Date | null } | null;
  } = {},
) {
  const base = setup({ seed: o.seed });
  const insertIfAbsent = vi.fn(async () =>
    o.invited || o.member ? null : ({ id: 'inv-1' } as never),
  );
  const tx = {
    ...base.tx,
    users: { findByEmail: vi.fn(async () => (o.account ? { id: 'u-old' } : null)) },
    decks: { findById: vi.fn(async () => (o.deck === undefined ? DECK : o.deck)) },
    deckInvites: {
      insertIfAbsent,
      renew: vi.fn(),
      findById: vi.fn(async () => o.openInvite ?? null),
    },
    memberships: { hasLive: vi.fn(async () => !!o.member) },
  };
  const service = createWaitlistAdminService({
    env: { API_URL: 'https://api.example.test', WAITLIST_INVITE_TTL_DAYS: 7 },
    now: () => NOW,
    mailer: { send: base.send },
    waitlist: {
      listForAdmin: base.listForAdmin,
      countsByStatus: base.countsByStatus,
      markMailed: vi.fn(async () => {}),
    },
    platformAdmins: { is: () => !!o.adminAddress },
    transaction: async (fn: (t: never) => Promise<unknown>) => fn(tx as never),
    decisions: decisionLogger<WaitlistAdminDecisions>('waitlist-admin', {
      parent: base.logger,
      levels: WAITLIST_ADMIN_DECISION_LEVELS,
    }),
  } as never) as unknown as {
    invite(
      a: PlatformAdmin,
      id: string,
      c: typeof ctx,
      body?: object,
    ): Promise<{ deckSkipped: Skip | null }>;
  };
  return { ...base, tx, service, insertIfAbsent };
}

describe('waitlistAdmin.invite with a deck (055 T037)', () => {
  const body = { deckId: DECK.id, role: 'reader' };

  it('invited with a deck: rides along, event carries deckId and role, never registers', async () => {
    const t = setupDeck();
    const res = await t.service.invite(ADMIN, ID, ctx, body);
    expect(res.deckSkipped).toBeNull();
    expect(t.insertIfAbsent).toHaveBeenCalledTimes(1);
    expect(t.register).not.toHaveBeenCalled();
    await t.flush();
    expect(expectDecision(t.lines, 'waitlist.admin', { outcome: 'invited' })).toMatchObject({
      deckId: DECK.id,
      role: 'reader',
    });
  });

  it('invited without a deck has no deckId or role and does not register', async () => {
    const t = setupDeck();
    await t.service.invite(ADMIN, ID, ctx);
    expect(t.insertIfAbsent).not.toHaveBeenCalled();
    expect(t.register).not.toHaveBeenCalled();
    await t.flush();
    const line = expectDecision(t.lines, 'waitlist.admin', { outcome: 'invited' });
    expect(line.deckId).toBeUndefined();
  });

  it.each([
    ['open', { expiresAt: new Date(NOW.getTime() + DAY_MS) }, false],
    ['expired', { expiresAt: new Date(NOW.getTime() - DAY_MS) }, true],
  ] as const)(
    'resent with a %s invite: wasExpired = %s, deck and role kept',
    async (_n, openInvite, wasExpired) => {
      const t = setupDeck({
        seed: entry({
          status: 'invited',
          invitedAt: NOW,
          invitedBy: ADMIN.id,
          inviteExpiresAt: openInvite.expiresAt,
          deckInviteId: 'inv-1',
        } as never),
        openInvite,
      });
      await t.service.invite(ADMIN, ID, ctx, { deckId: 'ignored', role: 'editor' });
      expect(t.register).not.toHaveBeenCalled();
      await t.flush();
      expect(expectDecision(t.lines, 'waitlist.admin', { outcome: 'resent' })).toMatchObject({
        deckId: DECK.id,
        wasExpired,
      });
    },
  );

  it.each([
    ['already_invited', { invited: true }, 'info'],
    ['already_member', { member: true }, 'info'],
    ['account_exists', { account: true }, 'info'],
    ['admin_address', { adminAddress: true }, 'warn'],
  ] as const)('deck_skipped · %s', async (reason, opts, level) => {
    const t = setupDeck(opts);
    const res = await t.service.invite(ADMIN, ID, ctx, body);
    expect(res.deckSkipped).toBe(reason);
    expect(t.register).not.toHaveBeenCalled();
    await t.flush();
    expect(
      expectDecision(t.lines, 'waitlist.admin', { outcome: 'deck_skipped', reason }),
    ).toMatchObject({
      level,
      entryId: ID,
      deckId: DECK.id,
    });
  });

  it.each([
    ['not_invitable', { seed: entry({ status: 'pending' }) }, body],
    ['not_invitable', { seed: entry({ status: 'removed', removedAt: NOW }) }, body],
    ['deck_not_communal', { deck: null }, body],
    ['deck_not_communal', { deck: { ...DECK, kind: 'shared' } }, body],
    ['deck_not_communal', { deck: { ...DECK, deletedAt: NOW } }, body],
    ['invite_role', {}, { deckId: DECK.id, role: 'maintainer' }],
    ['invite_role', {}, { deckId: DECK.id, role: 'owner' }],
  ] as const)('refused · %s', async (reason, opts, b) => {
    const t = setupDeck(opts as never);
    const err = await rejection(t.service.invite(ADMIN, ID, ctx, b) as Promise<unknown>);
    expect(err.status).toBe(409);
    expect(t.register).not.toHaveBeenCalled();
    expect(t.send).not.toHaveBeenCalled();
    await t.flush();
    expect(expectDecision(t.lines, 'waitlist.admin', { outcome: 'refused', reason })).toMatchObject(
      {
        level: 'warn',
        actorId: ADMIN.id,
      },
    );
  });
});
