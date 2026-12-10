import { describe, expect, it } from 'vitest';
import { deletionConfirmSchema } from '@gobbit/shared/account-deletion';

const id = '11111111-1111-4111-8111-111111111111';
const issues = (body: unknown) => {
  const r = deletionConfirmSchema.safeParse(body);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('POST /me/deletion body', () => {
  it('needs no acknowledged when every deck is a handover', () => {
    expect(
      issues({ confirm: true, decks: [{ deckId: id, outcome: 'handover', heirUserId: id }] }),
    ).toEqual([]);
  });

  it.each(['waiting', 'removed'])('asks for acknowledged on a %s deck', (outcome) => {
    expect(issues({ confirm: true, decks: [{ deckId: id, outcome }] })).toContain(
      'not_acknowledged',
    );
  });

  it('refuses a handover without an heir and a confirm that is not true', () => {
    expect(issues({ confirm: true, decks: [{ deckId: id, outcome: 'handover' }] })).toContain(
      'heir_required',
    );
    expect(issues({ confirm: false, decks: [] }).length).toBeGreaterThan(0);
  });
});
