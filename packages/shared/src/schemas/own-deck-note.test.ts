import { describe, it, expect } from 'vitest';
import { ownDeckNoteActionSchema } from './own-deck-note';

describe('ownDeckNoteActionSchema', () => {
  it('accepts opened and dismissed', () => {
    expect(ownDeckNoteActionSchema.safeParse({ action: 'opened' }).success).toBe(true);
    expect(ownDeckNoteActionSchema.safeParse({ action: 'dismissed' }).success).toBe(true);
  });

  it('rejects other values and a missing action', () => {
    expect(ownDeckNoteActionSchema.safeParse({ action: 'closed' }).success).toBe(false);
    expect(ownDeckNoteActionSchema.safeParse({}).success).toBe(false);
  });
});
