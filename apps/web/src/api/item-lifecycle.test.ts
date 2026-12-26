import { QueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeReminder } from '../test/fixtures';
import type { PagesData } from './favorite-cache';
import { itemListQuery, queryKeys, SEARCH_KEY } from './query-keys';

const POST = vi.fn();
const DELETE = vi.fn();
const unwrap = vi.fn();
vi.mock('./client', () => ({ api: { POST, DELETE }, unwrap }));
const trackContent = vi.fn();
vi.mock('../analytics/analytics', () => ({ trackContent }));
const { applyLifecycle, belongsTo, expectedItem, nextListData, rollbackLifecycle, runLifecycle } =
  await import('./item-lifecycle');

const allKey = queryKeys.items('family', { kind: 'all' });
const archivedKey = queryKeys.items('family', { kind: 'archived' });
const deletedKey = queryKeys.items('family', { kind: 'deleted' });

const pages = (...items: Item[]): PagesData => ({
  pages: [{ data: items, nextCursor: null }],
  pageParams: [null],
});
const ids = (qc: QueryClient, key: readonly unknown[]) =>
  qc.getQueryData<PagesData>(key)!.pages[0].data.map((i) => i.id);

const card = makeItem({ id: 'i1', createdAt: '2026-01-02T00:00:00.000Z' });
const older = makeItem({ id: 'i0', createdAt: '2026-01-01T00:00:00.000Z' });

function seed(): QueryClient {
  const qc = new QueryClient();
  qc.setQueryData(allKey, pages(card, older));
  qc.setQueryData(archivedKey, pages());
  qc.setQueryData(deletedKey, pages());
  qc.setQueryData(queryKeys.item('i1'), card);
  return qc;
}

beforeEach(() => {
  POST.mockReset();
  DELETE.mockReset();
  unwrap.mockReset();
  trackContent.mockReset();
});

describe('expectedItem', () => {
  it('maps each action to the state the server returns', () => {
    const now = new Date('2026-02-01T00:00:00.000Z');
    expect(expectedItem(card, 'archive').status).toBe('archived');
    expect(expectedItem({ ...card, status: 'archived' }, 'restore').status).toBe('published');
    expect(expectedItem(card, 'delete', now).deletedAt).toBe(now.toISOString());
    expect('deletedAt' in expectedItem({ ...card, deletedAt: now.toISOString() }, 'undelete')).toBe(
      false,
    );
  });
});

describe('belongsTo', () => {
  it('decides per list, and defers category lists to the refetch', () => {
    const archived = { ...card, status: 'archived' as const };
    expect(belongsTo({ kind: 'archived' }, archived)).toBe(true);
    expect(belongsTo({ kind: 'all' }, archived)).toBe(false);
    expect(belongsTo({ kind: 'deleted' }, { ...card, deletedAt: 'x' })).toBe(true);
    expect(belongsTo({ kind: 'all' }, { ...card, deletedAt: 'x' })).toBe(false);
    expect(belongsTo({ kind: 'category', slug: 'general' }, card)).toBeNull();
    expect(belongsTo({ kind: 'category', slug: 'general' }, archived)).toBe(false);
  });
});

describe('Upcoming (037)', () => {
  const upcoming = { kind: 'upcoming' } as const;
  const hidden = makeReminder({ hidden: true }, { id: 'r1' });

  it('keeps hidden reminders (any status) for the refetch and drops revealed or deleted ones', () => {
    expect(belongsTo(upcoming, hidden)).toBeNull();
    expect(belongsTo(upcoming, { ...hidden, status: 'archived' })).toBeNull();
    expect(belongsTo(upcoming, makeReminder({ hidden: false }))).toBe(false);
    expect(belongsTo(upcoming, { ...hidden, deletedAt: 'x' })).toBe(false);
    expect(belongsTo(upcoming, card)).toBe(false);
  });

  it('replaces a listed reminder in place (the list sorts ascending) and never inserts', () => {
    const later = makeReminder({ hidden: true }, { id: 'r2' });
    const data = pages(hidden, later);
    const archived = { ...hidden, status: 'archived' as const };
    const next = nextListData(upcoming, data, archived)!;
    expect(next.pages[0].data.map((i) => i.id)).toEqual(['r1', 'r2']);
    expect(next.pages[0].data[0]!.status).toBe('archived');
    const other = makeReminder({ hidden: true }, { id: 'r3' });
    expect(nextListData(upcoming, data, other)).toBe(data);
  });
});

describe('Cards to check (069)', () => {
  const toCheck = { kind: 'to-check' } as const;
  const old = '2000-01-01T00:00:00.000Z';
  const due = makeItem({ id: 'd1', verifiedAt: old });
  const next = makeItem({ id: 'd2', verifiedAt: old });

  it('asks the API for flag=to-check', () => {
    expect(itemListQuery(toCheck, null)).toEqual({ limit: 20, flag: 'to-check' });
  });

  it('drops archived, deleted and no longer due cards at once', () => {
    const data = pages(due, next);
    for (const gone of [
      { ...due, status: 'archived' as const },
      { ...due, deletedAt: old },
      { ...due, lastCheckedAt: new Date().toISOString() },
    ]) {
      expect(nextListData(toCheck, data, gone)!.pages[0].data.map((i) => i.id)).toEqual(['d2']);
    }
  });

  it('replaces any other change in place and never inserts', () => {
    const data = pages(due, next);
    const edited = { ...next, title: 'Edited' };
    expect(nextListData(toCheck, data, edited)!.pages[0].data).toEqual([due, edited]);
    expect(nextListData(toCheck, data, makeItem({ id: 'd3', verifiedAt: old }))).toBe(data);
  });
});

describe('applyLifecycle (D146)', () => {
  it('archive moves the card from the deck list into Archived', async () => {
    const qc = seed();
    await applyLifecycle(qc, { item: card, deckSlug: 'family', action: 'archive' });

    expect(ids(qc, allKey)).toEqual(['i0']);
    expect(ids(qc, archivedKey)).toEqual(['i1']);
    expect(qc.getQueryData<Item>(queryKeys.item('i1'))!.status).toBe('archived');
  });

  it('delete moves the card into Recently deleted', async () => {
    const qc = seed();
    await applyLifecycle(qc, { item: card, deckSlug: 'family', action: 'delete' });

    expect(ids(qc, allKey)).toEqual(['i0']);
    expect(ids(qc, deletedKey)).toEqual(['i1']);
  });

  it('rollback restores every touched query', async () => {
    const qc = seed();
    const before = qc.getQueryData(allKey);
    const snapshot = await applyLifecycle(qc, { item: card, deckSlug: 'family', action: 'delete' });

    rollbackLifecycle(qc, 'i1', snapshot);

    expect(qc.getQueryData(allKey)).toEqual(before);
    expect(ids(qc, deletedKey)).toEqual([]);
    expect(qc.getQueryData<Item>(queryKeys.item('i1'))).toEqual(card);
  });
});

describe('runLifecycle', () => {
  it('sends the action and invalidates search, the deck lists and the card', async () => {
    const qc = seed();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    unwrap.mockResolvedValue(undefined);

    await runLifecycle(qc, { item: card, deckSlug: 'family', action: 'archive' });

    expect(POST).toHaveBeenCalledWith('/items/{id}/archive', { params: { path: { id: 'i1' } } });
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(
      expect.arrayContaining([
        [SEARCH_KEY],
        queryKeys.deckItemLists('family'),
        queryKeys.item('i1'),
        // 064: the review count and the reports list
        queryKeys.review('family'),
      ]),
    );
  });

  it('sends an Undo only after the action it undoes has finished', async () => {
    const qc = seed();
    const order: string[] = [];
    let finishDelete!: () => void;
    unwrap.mockImplementationOnce(
      () =>
        new Promise<void>(
          (resolve) => (finishDelete = () => (order.push('delete done'), resolve())),
        ),
    );
    unwrap.mockImplementationOnce(async () => void order.push('undelete sent'));

    const first = runLifecycle(qc, { item: card, deckSlug: 'family', action: 'delete' });
    const undo = runLifecycle(qc, { item: card, deckSlug: 'family', action: 'undelete' });
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual([]);
    finishDelete();
    await Promise.all([first, undo]);
    expect(order).toEqual(['delete done', 'undelete sent']);
  });

  it.each([
    ['archive', 'success'],
    ['restore', 'success'],
    ['delete', 'success'],
    ['undelete', 'success'],
    ['archive', 'failure'],
  ] as const)(
    'invalidates every Saved list only after %s has finished: %s',
    async (action, outcome) => {
      let settle!: () => void;
      unwrap.mockImplementation(
        () =>
          new Promise<void>((resolve, reject) => {
            settle = () => (outcome === 'success' ? resolve() : reject(new Error('network')));
          }),
      );
      const qc = seed();
      const savedKeys = [
        [...queryKeys.saved, 'all'],
        [...queryKeys.saved, 'like'],
      ];
      for (const key of savedKeys) qc.setQueryData(key, pages(card));
      const invalidated = () => savedKeys.map((key) => qc.getQueryState(key)?.isInvalidated);

      const done = runLifecycle(qc, { item: card, deckSlug: 'family', action }).catch(() => {});
      await vi.waitFor(() => expect(unwrap).toHaveBeenCalled());
      expect(invalidated()).toEqual([false, false]);

      settle();
      await done;
      expect(invalidated()).toEqual([true, true]);
    },
  );

  it('delete uses DELETE', async () => {
    const qc = seed();
    unwrap.mockResolvedValue(undefined);
    await runLifecycle(qc, { item: card, deckSlug: 'family', action: 'delete' });
    expect(DELETE).toHaveBeenCalledWith('/items/{id}', { params: { path: { id: 'i1' } } });
    expect(trackContent).toHaveBeenCalledWith('card-deleted', {
      deckId: card.deckId,
      itemId: 'i1',
      type: card.type,
      channel: 'card-menu',
    });
  });

  it('archive, restore and undelete are card edits on their own channel (D256)', async () => {
    unwrap.mockResolvedValue(undefined);
    for (const action of ['archive', 'restore', 'undelete'] as const) {
      await runLifecycle(seed(), { item: card, deckSlug: 'family', action });
      expect(trackContent).toHaveBeenLastCalledWith(
        'card-edited',
        expect.objectContaining({ itemId: 'i1', channel: action }),
      );
    }
  });

  it('rolls back and rethrows when the request fails', async () => {
    const qc = seed();
    // keep the rolled-back cache visible: no refetch in this unit test
    vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    const failure = new Error('network');
    unwrap.mockRejectedValue(failure);

    await expect(
      runLifecycle(qc, { item: card, deckSlug: 'family', action: 'archive' }),
    ).rejects.toBe(failure);

    expect(ids(qc, allKey)).toEqual(['i1', 'i0']);
    expect(ids(qc, archivedKey)).toEqual([]);
    expect(trackContent).not.toHaveBeenCalled();
  });
});
