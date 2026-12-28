import { describe, expect, it } from 'vitest';

import { itemTypes } from '../enums';
import {
  checkCutoff,
  checkMonthText,
  isCheckable,
  isCheckDue,
  parseCheckMonth,
  STALE_MONTHS,
} from './index';

const at = (iso: string) => new Date(iso);
const now = at('2026-09-15T12:00:00.000Z');
const card = {
  type: 'text' as const,
  status: 'published' as const,
  verifiedAt: '2025-01-01T00:00:00.000Z',
  lastCheckedAt: null as string | null,
};

describe('checkCutoff', () => {
  it.each([
    ['2026-09-15T12:34:56.789Z', '2026-03-15T12:34:56.789Z'],
    ['2026-08-31T10:00:00.000Z', '2026-02-28T10:00:00.000Z'],
    ['2024-08-31T10:00:00.000Z', '2024-02-29T10:00:00.000Z'],
    ['2026-03-10T00:00:00.000Z', '2025-09-10T00:00:00.000Z'],
  ])('%s -> %s', (from, expected) => {
    expect(STALE_MONTHS).toBe(6);
    expect(checkCutoff(at(from)).toISOString()).toBe(expected);
  });
});

describe('isCheckDue', () => {
  const edge = checkCutoff(now);
  const before = new Date(edge.getTime() - 1);

  it('is strictly before the cut-off', () => {
    expect(isCheckDue({ ...card, verifiedAt: edge.toISOString() }, now)).toBe(false);
    expect(isCheckDue({ ...card, verifiedAt: before.toISOString() }, now)).toBe(true);
  });

  it('takes the check date over the publish date', () => {
    expect(isCheckDue({ ...card, lastCheckedAt: now.toISOString() }, now)).toBe(false);
    expect(
      isCheckDue(
        { ...card, verifiedAt: now.toISOString(), lastCheckedAt: before.toISOString() },
        now,
      ),
    ).toBe(true);
  });

  it('is not due with neither date, unpublished or deleted', () => {
    expect(isCheckDue({ ...card, verifiedAt: null }, now)).toBe(false);
    expect(isCheckDue({ ...card, status: 'archived' }, now)).toBe(false);
    expect(isCheckDue({ ...card, deletedAt: now.toISOString() }, now)).toBe(false);
  });

  it('leaves out events, reminders and surveys', () => {
    const out = itemTypes.filter((type) => !isCheckable(type));
    expect(out).toEqual(['reminder', 'event', 'survey']);
    for (const type of itemTypes) {
      expect(isCheckDue({ ...card, type }, now)).toBe(!out.includes(type));
    }
  });
});

describe('checkMonthText', () => {
  it.each(['2024-05-01T00:00:00.000Z', '2024-05-31T23:59:59.999Z'])('reads %s in UTC', (iso) => {
    expect(checkMonthText(iso, 'en-GB')).toBe('May 2024');
    expect(checkMonthText(at(iso), 'he-IL')).toBe('מאי 2024');
  });
});

describe('parseCheckMonth', () => {
  it.each(['2000-01', '2026-09'])('takes %s as its first UTC moment', (month) => {
    expect(parseCheckMonth(month, now)?.toISOString()).toBe(`${month}-01T00:00:00.000Z`);
  });

  it.each(['1999-12', '2026-10', '2026-13', '2026-00', '2026-3', '2026-03-01', ''])(
    'refuses "%s"',
    (month) => {
      expect(parseCheckMonth(month, now)).toBeNull();
    },
  );
});
