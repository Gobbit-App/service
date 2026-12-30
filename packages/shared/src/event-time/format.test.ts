import { describe, expect, it } from 'vitest';
import {
  formatEventAbsolute,
  formatEventStatus,
  formatEventWhen,
  zoneCity,
  type EventStatusLabels,
} from './format';
import type { EventSpan } from './phase';

const TZ = 'Asia/Jerusalem';
const timed: EventSpan = {
  startsAt: '2026-12-03T16:00:00Z',
  endsAt: '2026-12-03T18:00:00Z',
  allDay: false,
  timeZone: TZ,
};
const allDay: EventSpan = {
  startsAt: '2026-12-02T22:00:00Z',
  endsAt: '2026-12-04T22:00:00Z',
  allDay: true,
  timeZone: TZ,
};
const oneDay: EventSpan = { ...allDay, endsAt: '2026-12-03T22:00:00Z' };
const now = new Date('2026-11-09T10:00:00Z');

describe('formatEventWhen', () => {
  it('formats a timed event in the viewer zone', () => {
    expect(formatEventWhen(timed, TZ, { now })).toEqual({
      date: 'Thu 3 Dec',
      time: '18:00',
      until: '20:00',
      range: 'Thu 3 Dec, 18:00–20:00',
      zoneNote: null,
    });
  });

  it("notes the event's zone when the viewer's clock differs", () => {
    const w = formatEventWhen(timed, 'Europe/London', { now });
    expect(w.time).toBe('16:00');
    expect(w.zoneNote).toBe('18:00 Jerusalem time');
  });

  it('hides the default end unless asked', () => {
    expect(formatEventWhen(timed, TZ, { hasEnd: false }).until).toBeNull();
    expect(formatEventWhen(timed, TZ, { hasEnd: false, showDefaultEnd: true }).until).toBe('20:00');
  });

  it('formats all-day ranges and single days', () => {
    expect(formatEventWhen(allDay, 'America/New_York', { now }).range).toBe('Thu 3 – Fri 4 Dec');
    expect(formatEventWhen(oneDay, TZ, { now }).range).toBe('Thu 3 Dec');
  });

  it('adds the year outside the current one', () => {
    const next: EventSpan = {
      ...timed,
      startsAt: '2027-01-05T16:00:00Z',
      endsAt: '2027-01-05T17:00:00Z',
    };
    expect(formatEventWhen(next, TZ, { now }).date).toBe('Tue 5 Jan 2027');
  });
});

describe('formatEventAbsolute', () => {
  it('names the zone for timed events', () => {
    expect(formatEventAbsolute(timed)).toBe('Thu 3 Dec, 18:00–20:00 (Asia/Jerusalem)');
    expect(formatEventAbsolute(allDay)).toBe('Thu 3 – Fri 4 Dec');
  });
});

describe('formatEventStatus', () => {
  it.each([
    ['2026-11-30T10:00:00Z', 'In 3 days · Thu 3 Dec, 18:00'],
    ['2026-12-02T10:00:00Z', 'Tomorrow · 18:00'],
    ['2026-12-03T08:00:00Z', 'Today · 18:00'],
    ['2026-12-03T17:00:00Z', 'Happening now · until 20:00'],
    ['2026-12-04T08:00:00Z', 'Ended · Thu 3 Dec'],
    ['2026-11-09T10:00:00Z', 'Thu 3 Dec, 18:00'],
  ])('at %s → %s', (at, text) => {
    expect(formatEventStatus(timed, new Date(at), TZ)).toBe(text);
  });

  it('says only "Happening now" when there is no end to show', () => {
    const at = new Date('2026-12-03T17:00:00Z');
    expect(formatEventStatus(timed, at, TZ, { hasEnd: false })).toBe('Happening now');
  });

  const labels: EventStatusLabels = {
    ended: (date) => `הסתיים · ${date}`,
    now: 'מתקיים עכשיו',
    nowUntil: (until) => `מתקיים עכשיו · עד ${until}`,
    today: (when) => `היום · ${when}`,
    tomorrow: (when) => `מחר · ${when}`,
    inDays: (days, when) => `בעוד ${days} ימים · ${when}`,
  };
  const he = { locale: 'he-IL', labels };

  it.each([
    ['2026-11-30T10:00:00Z', 'בעוד 3 ימים · יום ה׳ 3 בדצמ׳, 18:00'],
    ['2026-12-02T10:00:00Z', 'מחר · 18:00'],
    ['2026-12-03T08:00:00Z', 'היום · 18:00'],
    ['2026-12-03T17:00:00Z', 'מתקיים עכשיו · עד 20:00'],
    ['2026-12-04T08:00:00Z', 'הסתיים · יום ה׳ 3 בדצמ׳'],
    ['2026-11-09T10:00:00Z', 'יום ה׳ 3 בדצמ׳, 18:00'],
  ])('at %s → %s with Hebrew labels', (at, text) => {
    expect(formatEventStatus(timed, new Date(at), TZ, he)).toBe(text);
  });

  it('uses the labels for a bare "now" and for all-day events', () => {
    const during = new Date('2026-12-03T17:00:00Z');
    expect(formatEventStatus(timed, during, TZ, { ...he, hasEnd: false })).toBe('מתקיים עכשיו');
    const status = (at: string) => formatEventStatus(oneDay, new Date(at), TZ, he);
    expect(status('2026-11-30T10:00:00Z')).toBe('בעוד 3 ימים · יום ה׳ 3 בדצמ׳');
    expect(status('2026-12-02T10:00:00Z')).toBe('מחר · יום ה׳ 3 בדצמ׳');
  });
});

describe('formatEventWhen all-day range in one month', () => {
  const span: EventSpan = {
    allDay: true,
    startsAt: '2026-12-02T22:00:00Z',
    endsAt: '2026-12-05T22:00:00Z',
    timeZone: TZ,
  };

  it.each([
    ['en-GB', undefined, 'Thu 3 – Sat 5 Dec'],
    ['en-GB', '2027-01-01T00:00:00Z', 'Thu 3 – Sat 5 Dec 2026'],
    ['en-US', undefined, 'Thu Dec 3 – Sat Dec 5'],
    ['en-US', '2027-01-01T00:00:00Z', 'Thu Dec 3 – Sat Dec 5 2026'],
    ['he-IL', undefined, 'יום ה׳ 3 – שבת 5 בדצמ׳'],
  ])('%s (now %s) → %s', (locale, now, range) => {
    const options = { locale, ...(now ? { now: new Date(now) } : {}) };
    expect(formatEventWhen(span, TZ, options).range).toBe(range);
  });
});

describe('zoneCity', () => {
  it('takes the last part of the zone name', () => {
    expect(zoneCity('America/New_York')).toBe('New York');
    expect(zoneCity('UTC')).toBe('UTC');
  });
});

describe('locale option', () => {
  it('formats in the given locale and passes the zone suffix through', () => {
    const he = formatEventWhen(timed, 'UTC', { locale: 'he-IL', zoneSuffix: (c) => `שעון ${c}` });
    expect(he.date).not.toBe(formatEventWhen(timed, 'UTC').date);
    expect(he.zoneNote).toContain('שעון Jerusalem');
    expect(formatEventWhen(timed, 'UTC', { locale: 'en-GB' })).toEqual(
      formatEventWhen(timed, 'UTC'),
    );
  });
});

describe('he-IL', () => {
  const he = { locale: 'he-IL', now };
  const range = (startsAt: string, endsAt: string) =>
    formatEventWhen({ startsAt, endsAt, allDay: true, timeZone: TZ }, 'UTC', he).range;

  it('shortens a same-month all-day range to the shared month', () => {
    expect(range('2026-12-02T22:00:00Z', '2026-12-04T22:00:00Z')).toBe('יום ה׳ 3 – יום ו׳ 4 בדצמ׳');
  });

  it('keeps both months across a month boundary and adds the year across years', () => {
    expect(range('2026-11-27T22:00:00Z', '2026-12-02T22:00:00Z')).toBe(
      'שבת 28 בנוב׳ – יום ד׳ 2 בדצמ׳',
    );
    expect(range('2026-12-29T22:00:00Z', '2027-01-02T22:00:00Z')).toBe(
      'יום ד׳ 30 בדצמ׳ – שבת 2 בינו׳ 2027',
    );
  });

  it("shows the event's own zone for absolute and timed forms", () => {
    expect(formatEventAbsolute(timed, he)).toBe('יום ה׳ 3 בדצמ׳, 18:00–20:00 (Asia/Jerusalem)');
    const w = formatEventWhen(timed, 'Europe/London', { ...he, zoneSuffix: (c) => `שעון ${c}` });
    expect(w.time).toBe('16:00');
    expect(w.zoneNote).toBe('18:00 שעון Jerusalem');
  });
});
