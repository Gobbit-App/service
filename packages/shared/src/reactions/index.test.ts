import { describe, it, expect } from 'vitest';
import { reactionKindSchema, reactionStateSchema, reactionsSchema } from './index';
import { itemSchema } from '../schemas/item';

const state = { count: 0, mine: false };

describe('reaction schemas', () => {
  it('accepts both kinds and refuses any other', () => {
    expect(reactionKindSchema.parse('like')).toBe('like');
    expect(reactionKindSchema.parse('useful')).toBe('useful');
    expect(reactionKindSchema.safeParse('love').success).toBe(false);
  });

  it('refuses a negative or fractional count', () => {
    expect(reactionStateSchema.safeParse({ count: -1, mine: false }).success).toBe(false);
    expect(reactionStateSchema.safeParse({ count: 1.5, mine: false }).success).toBe(false);
  });

  it('refuses an extra key such as a user id', () => {
    const userId = '550e8400-e29b-41d4-a716-446655440000';
    expect(reactionsSchema.safeParse({ like: state, useful: state }).success).toBe(true);
    expect(reactionStateSchema.safeParse({ ...state, userId }).success).toBe(false);
    expect(reactionsSchema.safeParse({ like: state, useful: state, userId }).success).toBe(false);
  });

  it('leaves reactions optional on an item', () => {
    const item = itemSchema.parse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      deckId: '550e8400-e29b-41d4-a716-446655440001',
      type: 'text',
      status: 'published',
      title: 'Bin day',
      body: '',
      payload: {},
      entities: {},
      sourceUrl: null,
      sourceKind: 'manual',
      verifiedAt: null,
      lastCheckedAt: null,
      createdBy: null,
      creator: null,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-01T08:00:00.000Z',
      categoryIds: [],
      isFavorite: false,
      linkHealth: null,
      cover: null,
    });
    expect(item.reactions).toBeUndefined();
  });
});
