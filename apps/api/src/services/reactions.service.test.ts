import { describe, expect, it, vi } from 'vitest';
import type { Reactions } from '@gobbit/shared/reactions';
import { notFound } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { Actor } from '../types';
import type { ReactionDecisions } from './reactions.events';
import { createReactionsService } from './reactions.service';

const ITEM = '11111111-1111-4111-8111-111111111111';
const actor = { user: { id: 'u1' }, via: 'session', requestId: 'r1' } as Actor;
const none = { count: 0, mine: false };
const state: Reactions = { like: { count: 2, mine: true }, useful: { count: 1, mine: false } };

function setup(o: { changed?: boolean; states?: Reactions; read?: () => Promise<never> } = {}) {
  const record = vi.fn();
  const repo = {
    add: vi.fn(async () => o.changed ?? true),
    remove: vi.fn(async () => o.changed ?? true),
    statesFor: vi.fn(async () => {
      const none = { count: 0, mine: false };
      return new Map([[ITEM, o.states ?? { like: none, useful: none }]]);
    }),
  };
  const getItem = vi.fn(
    o.read ??
      (async () =>
        ({ id: ITEM, deckId: 'd1', title: 'SENTINEL-TITLE', reactions: state }) as never),
  );
  const service = createReactionsService({
    repo,
    getItem,
    decisions: { record } as unknown as DecisionLogger<ReactionDecisions>,
  });
  return { service, record, repo, getItem };
}

const ids = { requestId: 'r1', actorId: 'u1', itemId: ITEM };

describe('reactions service (066)', () => {
  it('adds, records it with ids and kind only, and returns that kind', async () => {
    const { service, record, repo, getItem } = setup({ states: state });

    await expect(service.set(actor, ITEM, 'like', true)).resolves.toEqual(state.like);

    expect(getItem).toHaveBeenCalledWith(actor, ITEM);
    expect(repo.add).toHaveBeenCalledWith(ITEM, 'u1', 'like');
    expect(repo.remove).not.toHaveBeenCalled();
    expect(repo.statesFor).toHaveBeenCalledWith('u1', [ITEM]);
    expect(record.mock.calls).toEqual([
      [
        'reaction.set',
        { outcome: 'accepted', reason: 'added', ...ids, deckId: 'd1', kind: 'like' },
      ],
    ]);
  });

  it('removes, records it, and answers zero when the card has no reactions left', async () => {
    const { service, record, repo } = setup();

    await expect(service.set(actor, ITEM, 'useful', false)).resolves.toEqual(none);

    expect(repo.remove).toHaveBeenCalledWith(ITEM, 'u1', 'useful');
    expect(repo.add).not.toHaveBeenCalled();
    expect(record.mock.calls).toEqual([
      [
        'reaction.set',
        { outcome: 'accepted', reason: 'removed', ...ids, deckId: 'd1', kind: 'useful' },
      ],
    ]);
  });

  it.each([true, false])('records nothing for a repeat (on=%s)', async (on) => {
    const { service, record } = setup({ changed: false, states: state });

    await expect(service.set(actor, ITEM, 'like', on)).resolves.toEqual(state.like);

    expect(record).not.toHaveBeenCalled();
  });

  it.each([
    ['cannot be read', async () => Promise.reject(notFound('Item not found'))],
    ['has no reactions', async () => ({ id: ITEM, deckId: 'd1' }) as never],
  ])('refuses a card that %s as not_found', async (_, read) => {
    const { service, record, repo } = setup({ read });

    await expect(service.set(actor, ITEM, 'like', true)).rejects.toMatchObject({
      status: 404,
      detail: 'Item not found',
    });

    expect(repo.add).not.toHaveBeenCalled();
    expect(repo.remove).not.toHaveBeenCalled();
    expect(record.mock.calls).toEqual([
      ['reaction.set', { outcome: 'refused', reason: 'not_found', ...ids, kind: 'like' }],
    ]);
  });

  it('passes other errors through unrecorded', async () => {
    const boom = new Error('boom');
    const { service, record } = setup({ read: () => Promise.reject(boom) });

    await expect(service.set(actor, ITEM, 'like', true)).rejects.toBe(boom);

    expect(record).not.toHaveBeenCalled();
  });
});
