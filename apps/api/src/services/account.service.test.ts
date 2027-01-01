import { describe, it, expect, vi } from 'vitest';
import type { DeletionConfirm } from '@gobbit/shared';
import { createAccountService, type AccountDeps } from './account.service';

const NOW = new Date('2026-12-09T00:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
/** Not the default, so a window written into the code fails. */
const WINDOW_HOURS = 6;
const user = {
  id: 'u1',
  accountId: 'a1',
  email: 'me@x.test',
  displayName: 'Me',
  secondStepAt: NOW,
  hasMethod: true,
  stepPassed: true,
};
const deck = (id: string) => ({ id, name: id, slug: id, kind: 'shared', language: 'en' });
const member = (id: string, role: string, day: number) => ({
  membership: { role, acceptedAt: new Date(2026, 0, day) },
  user: { id, email: `${id}@x.test`, displayName: id },
});

function setup(
  rows: Record<string, ReturnType<typeof member>[]>,
  admin = false,
  adminEmails: string[] = [],
) {
  const decisions = { record: vi.fn() };
  const deckService = { handOver: vi.fn(), startWaiting: vi.fn() };
  const deletions = {
    insert: vi.fn().mockResolvedValue('del1'),
    markUserClosed: vi.fn(),
    lockUserClosed: vi.fn(async () => false),
    dropCredentials: vi.fn(),
    cancelInvites: vi.fn(),
  };
  const decks = {
    listByOwner: vi
      .fn()
      .mockResolvedValue([...Object.keys(rows).map(deck), { ...deck('p'), kind: 'personal' }]),
    lockLive: vi.fn(async (id: string) => deck(id)),
    softDelete: vi.fn(),
  };
  const memberships = { listByDeck: vi.fn(async (id: string) => rows[id]) };
  const mailer = { send: vi.fn() };
  const deckDecisions = { record: vi.fn() };
  const svc = createAccountService({
    decks,
    memberships,
    deckService,
    platformAdmins: { is: () => admin },
    adminEmails,
    transaction: (fn: (t: never) => Promise<unknown>) =>
      fn({
        tx: {},
        decks,
        memberships,
        sessions: { revokeAllForUser: vi.fn(async () => ({ sessions: 1, devices: 2 })) },
        deletions,
      } as never),
    mailer,
    origin: 'https://g.test',
    purgeDeck: vi.fn(),
    decisions,
    deckDecisions,
    sensitiveWindowHours: WINDOW_HOURS,
    now: () => NOW,
  } as unknown as AccountDeps);
  return { svc, decisions, deckService, deletions, decks, mailer, deckDecisions };
}

const rows = {
  co: [member('s1', 'editor', 3), member('o2', 'owner', 5), member('o1', 'owner', 2)],
  wait: [member('r1', 'reader', 1)],
  solo: [],
};

describe('account.service plan', () => {
  it('lists co-owners first, defaults per members, never the personal deck', async () => {
    const { svc } = setup(rows);
    const p = await svc.preview(user);
    expect(p.decks.map((d) => [d.deckId, d.outcome, d.heirUserId])).toEqual([
      ['co', 'handover', 'o1'],
      ['wait', 'waiting', null],
      ['solo', 'removed', null],
    ]);
    expect(p.decks[0].members.map((m) => m.userId)).toEqual(['o1', 'o2', 's1']);
  });

  it('blocks a platform admin', async () => {
    const { svc, decisions } = setup(rows, true);
    expect((await svc.preview(user)).blocked).toBe('platform_admin');
    await expect(svc.close(user, { confirm: true, decks: [] }, 'r')).rejects.toMatchObject({
      status: 403,
    });
    expect(decisions.record).toHaveBeenCalledWith(
      'account.delete',
      expect.objectContaining({ reason: 'platform_admin' }),
    );
  });
});

describe('account.service members', () => {
  it('lists only live accepted members, never the person or a pending invite', async () => {
    const pending = member('p1', 'owner', 1);
    pending.membership.acceptedAt = null as never;
    const { svc } = setup({ d: [member('u1', 'owner', 1), pending, member('r1', 'reader', 2)] });
    const [d] = (await svc.preview(user)).decks;
    expect(d.members.map((m) => m.userId)).toEqual(['r1']);
    expect([d.outcome, d.heirUserId]).toEqual(['waiting', null]);
  });
});

describe('account.service close', () => {
  it('lets any listed member inherit a co-owned deck, and refuses a pending one', async () => {
    const s = setup(rows);
    const pick = (heirUserId: string) =>
      s.svc.close(
        user,
        {
          confirm: true,
          acknowledged: true,
          decks: [
            { deckId: 'co', outcome: 'handover', heirUserId },
            { deckId: 'wait', outcome: 'waiting' },
            { deckId: 'solo', outcome: 'removed' },
          ],
        },
        'r',
      );
    await expect(pick('nobody')).rejects.toMatchObject({ status: 409 });
    await pick('s1');
    expect(s.deckService.handOver).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ toUserId: 's1', reason: 'deletion_choice' }),
    );
  });

  it('refuses a removed deck without acknowledgement and writes nothing', async () => {
    const s = setup({ solo: [] });
    await expect(
      s.svc.close(user, { confirm: true, decks: [{ deckId: 'solo', outcome: 'removed' }] }, 'r'),
    ).rejects.toMatchObject({ status: 422 });
    expect(s.decks.softDelete).not.toHaveBeenCalled();
    expect(s.mailer.send).not.toHaveBeenCalled();
  });

  const ok: DeletionConfirm['decks'] = [
    { deckId: 'co', outcome: 'handover' as const, heirUserId: 'o1' },
    { deckId: 'wait', outcome: 'waiting' as const },
    { deckId: 'solo', outcome: 'removed' as const },
  ];

  it('settles every deck, closes the user and mails last', async () => {
    const { svc, deckService, deletions, decks, mailer, decisions } = setup(rows);
    await svc.close(user, { confirm: true, acknowledged: true, decks: ok }, 'r');
    expect(deckService.handOver).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        toUserId: 'o1',
        reason: 'deletion_default',
        keepFormerOwner: true,
      }),
    );
    expect(deckService.startWaiting).toHaveBeenCalledTimes(1);
    expect(decks.softDelete).toHaveBeenCalledWith('solo', expect.any(Date));
    expect(deletions.markUserClosed).toHaveBeenCalled();
    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: user.email, allowClosed: true, idempotencyKey: 'del1' }),
    );
    expect(decisions.record).toHaveBeenCalledWith(
      'account.delete',
      expect.objectContaining({
        outcome: 'closed',
        handedOver: 1,
        waiting: 1,
        removed: 1,
        devicesForgotten: 2,
      }),
    );
  });

  it('mails every admin once per waiting deck and records started', async () => {
    const s = setup(rows, false, ['a@x.test', 'b@x.test']);
    await s.svc.close(user, { confirm: true, acknowledged: true, decks: ok }, 'r');
    const sent = s.mailer.send.mock.calls
      .map(([m]) => m)
      .filter((m) => m.subject.includes('needs an owner'));
    expect(sent.map((m) => m.to)).toEqual(['a@x.test', 'b@x.test']);
    expect(sent[0].text).toContain('https://g.test/admin/decks');
    expect(s.deckDecisions.record).toHaveBeenCalledWith('deck.owner_waiting', {
      outcome: 'started',
      deckId: 'wait',
      requestId: 'r',
    });
  });

  it('records started but sends no admin mail when none are configured', async () => {
    const s = setup(rows);
    await s.svc.close(user, { confirm: true, acknowledged: true, decks: ok }, 'r');
    expect(s.mailer.send.mock.calls.some(([m]) => m.subject.includes('needs an owner'))).toBe(
      false,
    );
    expect(s.deckDecisions.record).toHaveBeenCalledWith('deck.owner_waiting', expect.anything());
  });

  it('lets a plain member inherit a waiting deck, as a choice', async () => {
    const { svc, deckService } = setup({ wait: rows.wait });
    await svc.close(
      user,
      { confirm: true, decks: [{ deckId: 'wait', outcome: 'handover', heirUserId: 'r1' }] },
      'r',
    );
    expect(deckService.handOver).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ reason: 'deletion_choice' }),
    );
  });

  it('refuses waiting with a co-owner (422) and a missing acknowledgement (422)', async () => {
    const a = setup(rows);
    await expect(
      a.svc.close(
        user,
        {
          confirm: true,
          acknowledged: true,
          decks: [{ deckId: 'co', outcome: 'waiting' as const }, ok[1], ok[2]],
        },
        'r',
      ),
    ).rejects.toMatchObject({ status: 422 });
    expect(a.decisions.record).toHaveBeenCalledWith(
      'account.delete',
      expect.objectContaining({ reason: 'co_owner_must_inherit' }),
    );
    const b = setup(rows);
    await expect(b.svc.close(user, { confirm: true, decks: ok }, 'r')).rejects.toMatchObject({
      status: 422,
    });
    expect(b.decisions.record).toHaveBeenCalledWith(
      'account.delete',
      expect.objectContaining({ reason: 'not_acknowledged' }),
    );
    expect(b.deckService.handOver).not.toHaveBeenCalled();
  });

  it('answers 409 when the deck set, outcome or heir changed', async () => {
    const s = setup(rows);
    const run = (decks: DeletionConfirm['decks']) =>
      s.svc.close(user, { confirm: true, acknowledged: true, decks }, 'r');
    await expect(run(ok.slice(1))).rejects.toMatchObject({ status: 409 });
    await expect(run([{ ...ok[0], heirUserId: 'gone' }, ok[1], ok[2]])).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      run([ok[0], { deckId: 'wait', outcome: 'removed' }, { deckId: 'solo', outcome: 'waiting' }]),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('answers 503 when the closing mail fails', async () => {
    const s = setup(rows);
    s.mailer.send.mockRejectedValueOnce(new Error('down'));
    await expect(
      s.svc.close(user, { confirm: true, acknowledged: true, decks: ok }, 'r'),
    ).rejects.toMatchObject({ status: 503 });
  });
});

describe('account.service close and the second step (D730, D734)', () => {
  const shared = { solo: [] };
  const confirm: DeletionConfirm = {
    confirm: true,
    acknowledged: true,
    decks: [{ deckId: 'solo', outcome: 'removed' }],
  };

  it.each([
    ['not_set_up', { secondStepAt: null, hasMethod: false, stepPassed: false }],
    ['not_fresh', { secondStepAt: hoursAgo(WINDOW_HOURS + 1) }],
  ])('refuses closing with a shared deck as %s and writes nothing', async (reason, step) => {
    const s = setup(shared);
    await expect(s.svc.close({ ...user, ...step }, confirm, 'r')).rejects.toMatchObject({
      status: 403,
      extensions: { reason },
    });
    expect(s.deletions.insert).not.toHaveBeenCalled();
    expect(s.decks.softDelete).not.toHaveBeenCalled();
    expect(s.mailer.send).not.toHaveBeenCalled();
  });

  it('closes with a shared deck on a step within the window', async () => {
    const s = setup(shared);
    await s.svc.close({ ...user, secondStepAt: hoursAgo(WINDOW_HOURS - 1) }, confirm, 'r');
    expect(s.deletions.markUserClosed).toHaveBeenCalled();
  });

  it('asks for no step when only the personal deck is owned', async () => {
    const s = setup({});
    await s.svc.close(
      { ...user, secondStepAt: null, hasMethod: false, stepPassed: false },
      { confirm: true, decks: [] },
      'r',
    );
    expect(s.deletions.markUserClosed).toHaveBeenCalled();
  });
});

describe('account.service reopen', () => {
  function reopenSetup(userId: string | null) {
    const deletions = {
      claimUndo: vi.fn().mockResolvedValue(userId && { userId, deletionId: 'del1' }),
      reopenUser: vi.fn().mockResolvedValue(['d1']),
    };
    const purgeDeck = vi.fn();
    const decisions = { record: vi.fn() };
    const rateLimits = { enforce: vi.fn() };
    const svc = createAccountService({
      transaction: (fn: (t: never) => Promise<unknown>) => fn({ deletions } as never),
      purgeDeck,
      decisions,
      rateLimits,
      reopenPerIpPerHour: 5,
      openSession: vi.fn().mockResolvedValue({ token: 'sess' }),
      now: () => new Date('2026-12-09T00:00:00Z'),
    } as unknown as AccountDeps);
    return { svc, deletions, purgeDeck, decisions, rateLimits };
  }

  it('restores, purges, records and signs in', async () => {
    const s = reopenSetup('u1');
    expect(await s.svc.reopen('tok', '1.1.1.1', 'r1', null)).toEqual({ token: 'sess' });
    expect(s.deletions.reopenUser).toHaveBeenCalledWith('u1');
    expect(s.purgeDeck).toHaveBeenCalledWith('d1');
    expect(s.decisions.record).toHaveBeenCalledWith('account.reopen', {
      outcome: 'reopened',
      userId: 'u1',
      deletionId: 'del1',
      requestId: 'r1',
    });
  });

  it('answers 410 on any miss and restores nothing', async () => {
    const s = reopenSetup(null);
    await expect(s.svc.reopen('tok', '1.1.1.1', 'r1', null)).rejects.toMatchObject({ status: 410 });
    expect(s.deletions.reopenUser).not.toHaveBeenCalled();
    expect(s.decisions.record).toHaveBeenCalledWith('account.reopen', {
      outcome: 'refused',
      reason: 'gone',
      requestId: 'r1',
    });
  });
});
