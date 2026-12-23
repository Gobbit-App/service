import { describe, expect, it, vi } from 'vitest';
import { notFound } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { Actor } from '../types';
import type { ReportDecisions } from './reports.events';
import { createReportsService } from './reports.service';

const ITEM = '11111111-1111-4111-8111-111111111111';
const NOTE = 'SENTINEL-NOTE';
const now = new Date('2026-01-02T00:00:00Z');
const actor = { user: { id: 'u1' }, via: 'session', requestId: 'r1' } as Actor;
const row = { id: 'rep1', reason: 'wrong', note: NOTE, createdAt: now, updatedAt: now };

function setup(o: { open?: boolean; count?: number; status?: string; kind?: string } = {}) {
  const record = vi.fn();
  const repo = {
    findOpenByMember: vi.fn(async () => (o.open ? (row as never) : null)),
    upsertOpen: vi.fn(async () => row as never),
    deleteOpenByMember: vi.fn(async () => true),
    countCreatedSince: vi.fn(async () => ({
      count: o.count ?? 0,
      oldest: new Date(now.getTime() - 23 * 3_600_000),
    })),
  };
  const getItem = vi.fn(async (_actor: Actor, id: string) => {
    if (id !== ITEM) throw notFound('Item not found');
    return { id, deckId: 'd1', status: o.status ?? 'published' } as never;
  });
  const service = createReportsService({
    db: {} as never,
    memberships: {} as never,
    publicDecks: {} as never,
    logHash: () => '',
    repo: repo as never,
    deckMembers: async () => [],
    getItem,
    decks: { findById: async () => ({ kind: o.kind ?? 'shared' }) as never } as never,
    decisions: { record } as unknown as DecisionLogger<ReportDecisions>,
    now: () => now,
  });
  return { service, record, repo };
}

const events = (record: ReturnType<typeof vi.fn>) => record.mock.calls;
const noNote = (record: ReturnType<typeof vi.fn>) =>
  expect(JSON.stringify(record.mock.calls)).not.toContain(NOTE);

describe('reports service: member (064)', () => {
  it.each([
    [false, 'new'],
    [true, 'updated'],
  ])('records report.submit accepted (open=%s)', async (open, reason) => {
    const { service, record } = setup({ open });
    const res = await service.submit(actor, ITEM, { reason: 'wrong', note: NOTE });
    expect(res.created).toBe(!open);
    expect(events(record)).toEqual([
      [
        'report.submit',
        {
          outcome: 'accepted',
          reason,
          requestId: 'r1',
          actorId: 'u1',
          deckId: 'd1',
          itemId: ITEM,
          reportId: 'rep1',
          reportReason: 'wrong',
        },
      ],
    ]);
    noNote(record);
  });

  it('refuses at the daily cap, but not an update', async () => {
    const { service, record, repo } = setup({ count: 20 });
    await expect(
      service.submit(actor, ITEM, { reason: 'wrong', note: NOTE }),
    ).rejects.toMatchObject({
      status: 429,
      type: '/problems/report-limit',
      headers: { 'Retry-After': '3600' },
    });
    expect(repo.upsertOpen).not.toHaveBeenCalled();
    expect(events(record)[0]![1]).toMatchObject({ outcome: 'refused', reason: 'daily_limit' });
    noNote(record);
    const update = setup({ count: 20, open: true });
    await expect(update.service.submit(actor, ITEM, { reason: 'wrong' })).resolves.toBeTruthy();
  });

  it.each([
    ['unreadable', {}, '22222222-2222-4222-8222-222222222222'],
    ['unpublished', { status: 'proposed' }, ITEM],
    ['personal deck', { kind: 'personal' }, ITEM],
  ])('records not_found: %s', async (_name, opts, id) => {
    const { service, record } = setup(opts);
    await expect(service.submit(actor, id, { reason: 'wrong' })).rejects.toMatchObject({
      status: 404,
      detail: 'Item not found',
    });
    expect(events(record)[0]![1]).toMatchObject({ outcome: 'refused', reason: 'not_found' });
  });

  it('records invalid without the note', async () => {
    const { service, record, repo } = setup();
    await expect(service.submit(actor, ITEM, { reason: 'nope', note: NOTE })).rejects.toThrow();
    expect(repo.upsertOpen).not.toHaveBeenCalled();
    expect(events(record)[0]![1]).toMatchObject({ outcome: 'refused', reason: 'invalid' });
    noNote(record);
  });

  it('records report.withdraw, and nothing when none is open', async () => {
    const { service, record } = setup({ open: true });
    await service.withdraw(actor, ITEM);
    expect(events(record)).toEqual([
      [
        'report.withdraw',
        { outcome: 'accepted', requestId: 'r1', actorId: 'u1', itemId: ITEM, reportId: 'rep1' },
      ],
    ]);
    noNote(record);
    const none = setup();
    await expect(none.service.withdraw(actor, ITEM)).rejects.toMatchObject({ status: 404 });
    expect(none.record).not.toHaveBeenCalled();
  });
});
