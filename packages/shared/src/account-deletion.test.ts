import { describe, expect, it } from 'vitest';
import {
  deletionConfirmSchema,
  deletionPreviewSchema,
  reopenAccountSchema,
} from './account-deletion';

const deckId = '11111111-1111-4111-8111-111111111111';
const heir = '22222222-2222-4222-8222-222222222222';

describe('deletionConfirmSchema', () => {
  it('accepts handover with an heir and no acknowledgment', () => {
    const r = deletionConfirmSchema.safeParse({
      confirm: true,
      decks: [{ deckId, outcome: 'handover', heirUserId: heir }],
    });
    expect(r.success).toBe(true);
  });

  it('requires an heir for handover', () => {
    const r = deletionConfirmSchema.safeParse({
      confirm: true,
      acknowledged: true,
      decks: [{ deckId, outcome: 'handover' }],
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('heir_required');
    expect(r.error?.issues[0]?.path).toEqual(['decks', 0, 'heirUserId']);
  });

  it.each(['waiting', 'removed'] as const)('requires acknowledgment for %s', (outcome) => {
    const decks = [{ deckId, outcome }];
    const r = deletionConfirmSchema.safeParse({ confirm: true, decks });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('not_acknowledged');
    expect(
      deletionConfirmSchema.safeParse({ confirm: true, acknowledged: true, decks }).success,
    ).toBe(true);
  });

  it('accepts no decks and requires confirm: true', () => {
    expect(deletionConfirmSchema.safeParse({ confirm: true, decks: [] }).success).toBe(true);
    expect(deletionConfirmSchema.safeParse({ confirm: false, decks: [] }).success).toBe(false);
    expect(deletionConfirmSchema.safeParse({ decks: [] }).success).toBe(false);
  });

  it('rejects an unknown outcome', () => {
    const r = deletionConfirmSchema.safeParse({ confirm: true, decks: [{ deckId, outcome: 'x' }] });
    expect(r.success).toBe(false);
  });
});

describe('deletionPreviewSchema', () => {
  it('parses a preview and rejects a bad blocked value', () => {
    const decks = [
      {
        deckId,
        name: 'Family',
        outcome: 'handover',
        members: [{ userId: heir, name: 'Sam', role: 'owner' }],
        heirUserId: heir,
      },
    ];
    expect(deletionPreviewSchema.safeParse({ blocked: null, decks }).success).toBe(true);
    expect(deletionPreviewSchema.safeParse({ blocked: 'platform_admin', decks: [] }).success).toBe(
      true,
    );
    expect(deletionPreviewSchema.safeParse({ blocked: 'other', decks: [] }).success).toBe(false);
  });
});

describe('reopenAccountSchema', () => {
  it('requires a non-empty token', () => {
    expect(reopenAccountSchema.safeParse({ token: 't' }).success).toBe(true);
    expect(reopenAccountSchema.safeParse({ token: '' }).success).toBe(false);
  });
});
