// Contract for T021 (own-deck-note-gate.ts):
//   export interface OwnDeckNoteGateInput {
//     ownDeckNote: { welcomeClosedAt: string } | null; // ISO datetime from the deck DTO
//     today: Date;
//     consentPending: boolean;
//     hasWelcome: boolean;
//     welcomeDismissalPending: boolean;
//     donePendingForUser: boolean;
//     startsInBrowse: boolean;
//     hintDue: boolean;
//   }
//   export function ownDeckNoteDue(input: OwnDeckNoteGateInput): boolean
// Shown only when the local calendar day of `today` is after the local day of welcomeClosedAt (D536).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ownDeckNoteDue } from './own-deck-note-gate';

const base = {
  ownDeckNote: { welcomeClosedAt: '2026-12-03T10:00:00.000Z' },
  today: new Date('2026-12-04T10:00:00.000Z'),
  consentPending: false,
  hasWelcome: false,
  welcomeDismissalPending: false,
  donePendingForUser: false,
  startsInBrowse: false,
  hintDue: false,
};

describe('ownDeckNoteDue', () => {
  const tz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'UTC';
  });
  afterAll(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  it('shows on a day after the welcome was closed', () => {
    expect(ownDeckNoteDue(base)).toBe(true);
  });

  it('hides on the same local day', () => {
    const today = new Date('2026-12-03T22:00:00.000Z');
    expect(ownDeckNoteDue({ ...base, today })).toBe(false);
  });

  it('hides when there is no note', () => {
    expect(ownDeckNoteDue({ ...base, ownDeckNote: null })).toBe(false);
  });

  it('compares by the local day, not the UTC day', () => {
    process.env.TZ = 'Asia/Jerusalem'; // UTC+2 in December
    try {
      // 23:30 UTC on the 3rd is already the 4th locally
      const closed = { welcomeClosedAt: '2026-12-03T23:30:00.000Z' };
      const at = (iso: string) =>
        ownDeckNoteDue({ ...base, ownDeckNote: closed, today: new Date(iso) });
      expect(at('2026-12-04T08:00:00.000Z')).toBe(false);
      expect(at('2026-12-04T22:30:00.000Z')).toBe(true);
    } finally {
      process.env.TZ = 'UTC';
    }
  });

  it.each([
    'consentPending',
    'hasWelcome',
    'welcomeDismissalPending',
    'donePendingForUser',
  ] as const)('hides while %s holds', (flag) => {
    expect(ownDeckNoteDue({ ...base, [flag]: true })).toBe(false);
  });

  it('hides for hintDue only when the visit starts in Browse', () => {
    expect(ownDeckNoteDue({ ...base, hintDue: true, startsInBrowse: true })).toBe(false);
    expect(ownDeckNoteDue({ ...base, hintDue: true, startsInBrowse: false })).toBe(true);
    expect(ownDeckNoteDue({ ...base, hintDue: false, startsInBrowse: true })).toBe(true);
  });
});
