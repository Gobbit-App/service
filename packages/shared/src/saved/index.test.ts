import { describe, expect, it } from 'vitest';
import { SAVED_LABELS, savedCardSchema, savedQuerySchema } from './index';

const card = {
  itemId: '00000000-0000-4000-8000-000000000001',
  title: 'Soup',
  type: 'text',
  labels: ['favorite', 'useful'],
  deck: {
    id: '00000000-0000-4000-8000-000000000002',
    slug: 'me',
    name: 'My deck',
    language: 'en',
    domain: null,
  },
};

const accepts = (patch: object) => savedCardSchema.safeParse({ ...card, ...patch }).success;

describe('saved schemas', () => {
  it('lists the labels in display order', () => {
    expect(SAVED_LABELS).toEqual(['favorite', 'like', 'useful']);
    expect(accepts({})).toBe(true);
  });

  it('refuses an unknown label', () => {
    expect(accepts({ labels: ['pinned'] })).toBe(false);
    expect(savedQuerySchema.safeParse({ label: 'pinned' }).success).toBe(false);
  });

  it('refuses empty, repeated or unordered labels', () => {
    expect(accepts({ labels: [] })).toBe(false);
    expect(accepts({ labels: ['like', 'like'] })).toBe(false);
    expect(accepts({ labels: ['useful', 'favorite'] })).toBe(false);
  });

  it('refuses an extra key', () => {
    expect(accepts({ markedAt: '2026-01-01T00:00:00.000Z' })).toBe(false);
    expect(accepts({ deck: { ...card.deck, role: 'owner' } })).toBe(false);
  });
});
