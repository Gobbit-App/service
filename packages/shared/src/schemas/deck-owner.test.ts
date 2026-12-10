import { describe, expect, it } from 'vitest';
import { deckOwnerChangeSchema, waitingDeckListSchema } from './deck-owner';

const id = '11111111-1111-4111-8111-111111111111';

describe('deckOwnerChangeSchema', () => {
  it('accepts a user id and rejects extra keys or a bad id', () => {
    expect(deckOwnerChangeSchema.safeParse({ userId: id }).success).toBe(true);
    expect(deckOwnerChangeSchema.safeParse({ userId: id, role: 'owner' }).success).toBe(false);
    expect(deckOwnerChangeSchema.safeParse({ userId: 'nope' }).success).toBe(false);
  });
});

describe('waitingDeckListSchema', () => {
  const at = '2026-01-02T03:04:05.000Z';
  const deck = {
    deckId: id,
    name: 'Club',
    slug: 'club',
    waitingSince: at,
    members: [{ userId: id, name: 'Sam', role: 'maintainer', joinedAt: at }],
  };

  it('parses waiting decks', () => {
    expect(waitingDeckListSchema.safeParse({ decks: [deck] }).success).toBe(true);
    expect(waitingDeckListSchema.safeParse({ decks: [] }).success).toBe(true);
  });

  it('strips an email key on a member', () => {
    const leaky = { ...deck, members: [{ ...deck.members[0], email: 'a@b.co' }] };
    const out = waitingDeckListSchema.parse({ decks: [leaky] });
    expect(out.decks[0]!.members[0]).not.toHaveProperty('email');
  });

  it('rejects a bad role', () => {
    const bad = { ...deck, members: [{ ...deck.members[0], role: 'boss' }] };
    expect(waitingDeckListSchema.safeParse({ decks: [bad] }).success).toBe(false);
  });
});
