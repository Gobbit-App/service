import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeReminder } from '../test/fixtures';
import { REMINDER_COPY } from './reminder-copy';
import { formatDuration, formatWhen, reminderStatus } from './reminder-status';

const HOUR = 3_600_000;
const nameOf = (id: string | null) => (id === 'me' ? 'you' : id === 'u2' ? 'Dana' : 'someone');
const { en, he } = REMINDER_COPY;
const state = (overrides: Parameters<typeof makeReminder>[0]) => makeReminder(overrides).reminder!;

const HEBREW = /[\u0590-\u05FF]/;

// Stands in for the device: any formatter built without a locale gets this one.
const stubLocale = (locale: string) => {
  vi.restoreAllMocks(); // a second stub would otherwise wrap the first and recurse
  const Real = Intl.DateTimeFormat;
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    return new Real(locales ?? locale, options);
  } as unknown as typeof Intl.DateTimeFormat);
};

describe('reminder dates follow the device locale (D591)', () => {
  const iso = '2026-11-05T09:00:00.000Z';

  afterEach(() => vi.restoreAllMocks());

  it('writes English words on an en-US device', () => {
    stubLocale('en-US');
    expect(formatWhen(iso, 'UTC')).toBe('Thu 5 Nov 2026, 09:00');
  });

  it('writes Hebrew words on a he-IL device', () => {
    stubLocale('he-IL');
    const when = formatWhen(iso, 'UTC');
    expect(when).toMatch(HEBREW);
    expect(when).not.toMatch(/[A-Za-z]/);
    expect(when).toContain('2026');
    expect(when).toContain('09:00');
  });
});

describe('reminder status line (037)', () => {
  it('formats durations in the largest whole unit', () => {
    expect(formatDuration(30_000)).toBe('1 minute');
    expect(formatDuration(45 * 60_000)).toBe('45 minutes');
    expect(formatDuration(-3 * HOUR)).toBe('3 hours');
    expect(formatDuration(30 * HOUR)).toBe('30 hours');
    expect(formatDuration(50 * HOUR)).toBe('2 days');
  });

  it('formats a time as "Tue 5 Nov 2026, 09:00"', () => {
    expect(formatWhen('2026-11-05T09:00:00.000Z', 'UTC')).toBe('Thu 5 Nov 2026, 09:00');
  });

  it('pending: due in, overdue (warning) and shows on for hidden ones', () => {
    const deadline = '2026-11-05T09:00:00.000Z';
    const twoDaysBefore = new Date(Date.parse(deadline) - 50 * HOUR);
    expect(reminderStatus(state({ deadline }), nameOf, en, twoDaysBefore, 'UTC')).toEqual({
      text: 'Due in 2 days · Thu 5 Nov 2026, 09:00',
      tone: 'normal',
    });
    const late = new Date(Date.parse(deadline) + 3 * HOUR);
    expect(reminderStatus(state({ deadline }), nameOf, en, late, 'UTC')).toEqual({
      text: 'Overdue by 3 hours',
      tone: 'warning',
    });
    expect(
      reminderStatus(
        state({ deadline, revealAt: '2026-11-04T09:00:00.000Z', hidden: true }),
        nameOf,
        en,
        twoDaysBefore,
        'UTC',
      ).text,
    ).toBe('Shows on Wed 4 Nov 2026, 09:00 · Due Thu 5 Nov 2026, 09:00');
  });

  it('done and dismissed name who closed it, with the resolution', () => {
    expect(
      reminderStatus(state({ state: 'done', dismissedBy: 'u2', resolution: 'Paid' }), nameOf, en),
    ).toEqual({ text: 'Done by Dana · Paid', tone: 'muted' });
    expect(reminderStatus(state({ state: 'dismissed', dismissedBy: 'me' }), nameOf, en).text).toBe(
      'Dismissed by you',
    );
  });
});

describe('reminder status words come from copy (D591)', () => {
  const deadline = '2026-11-05T09:00:00.000Z';
  const before = (ms: number) => new Date(Date.parse(deadline) - ms);
  const hidden = state({ deadline, revealAt: '2026-11-04T09:00:00.000Z', hidden: true });

  afterEach(() => vi.restoreAllMocks());

  it('words every line in Hebrew', () => {
    stubLocale('he-IL');
    const pending = state({ deadline });
    const lines = [
      // singular, dual and plural of each unit
      ...[1, 2, 5].flatMap((n) =>
        [60_000, HOUR, 24 * HOUR].map(
          (unit) => reminderStatus(pending, nameOf, he, before(n * unit), 'UTC').text,
        ),
      ),
      reminderStatus(pending, nameOf, he, before(-3 * HOUR), 'UTC').text,
      reminderStatus(hidden, nameOf, he, before(50 * HOUR), 'UTC').text,
      ...(['done', 'dismissed'] as const).map(
        (closed) =>
          reminderStatus(state({ state: closed, dismissedBy: 'u2' }), nameOf, he, before(0), 'UTC')
            .text,
      ),
    ];
    for (const line of lines) {
      expect(line).toMatch(HEBREW);
      expect(line.replace('Dana', '')).not.toMatch(/[A-Za-z]/);
    }
    expect(lines.at(-1)).toContain('Dana');
  });

  it('takes the words from the copy and the date from the device', () => {
    stubLocale('en-US');
    const hebrewWords = reminderStatus(state({ deadline }), nameOf, he, before(50 * HOUR), 'UTC');
    expect(hebrewWords.text).toMatch(HEBREW);
    expect(hebrewWords.text).toContain(formatWhen(deadline, 'UTC'));

    stubLocale('he-IL');
    const englishWords = reminderStatus(state({ deadline }), nameOf, en, before(50 * HOUR), 'UTC');
    expect(englishWords.text).toBe(`Due in 2 days · ${formatWhen(deadline, 'UTC')}`);
    expect(englishWords.text).toMatch(HEBREW);
  });
});
