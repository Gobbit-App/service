import { describe, expect, it } from 'vitest';
import { eventSummary, eventWhenLine } from './event-summary';

const NOW = new Date('2030-01-01T00:00:00Z');

describe('eventWhenLine (D367)', () => {
  it('a timed event in its own zone, with the zone named', () => {
    const line = eventWhenLine(
      {
        allDay: false,
        start: '2030-12-05T18:00:00+02:00',
        end: '2030-12-05T20:00:00+02:00',
        timeZone: 'Asia/Jerusalem',
      },
      NOW,
    );
    expect(line).toContain('18:00');
    expect(line).toContain('20:00');
    expect(line).toContain('(Asia/Jerusalem)');
  });

  it('an all-day event has no clock time or zone', () => {
    const line = eventWhenLine(
      { allDay: true, start: '2030-12-05', end: '2030-12-07', timeZone: 'Europe/London' },
      NOW,
    );
    expect(line).not.toMatch(/\d\d:\d\d/);
    expect(line).not.toContain('Europe/London');
  });

  it('null for an unreadable payload', () => {
    expect(eventWhenLine({ allDay: false, start: 'nope', timeZone: 'UTC' })).toBeNull();
  });
});

describe('eventSummary (042 share description)', () => {
  const payload = {
    allDay: false,
    start: '2030-12-05T18:00:00Z',
    timeZone: 'UTC',
    location: ' Town Hall ',
    notify: { before: [], audience: { mode: 'people', userIds: ['secret-user'] } },
  };

  it('"date · location", never the audience', () => {
    const out = eventSummary({ type: 'event', payload }, NOW);
    expect(out).toMatch(/ · Town Hall$/);
    expect(out).not.toContain('secret-user');
  });

  it('just the date without a location', () => {
    const out = eventSummary({ type: 'event', payload: { ...payload, location: undefined } }, NOW);
    expect(out).not.toContain('·');
  });

  it('null for other types', () => {
    expect(eventSummary({ type: 'text', payload: {} })).toBeNull();
  });
});

describe('eventWhenLine yearly repeats (D402)', () => {
  it('shows the next occurrence of a yearly event, suffixed "every year"', () => {
    const line = eventWhenLine(
      {
        allDay: false,
        start: '2029-12-05T18:00:00Z',
        end: '2029-12-05T20:00:00Z',
        timeZone: 'UTC',
        repeat: 'yearly',
      },
      NOW,
    );
    // 5 Dec 2030 is a Thursday; the stored 2029 date (a Wednesday) has ended by NOW.
    expect(line).toContain('Thu 5 Dec');
    expect(line).toMatch(/ · every year$/);
  });

  it('leaves a one-off event without the suffix', () => {
    const line = eventWhenLine(
      { allDay: true, start: '2030-12-05', end: '2030-12-07', timeZone: 'UTC' },
      NOW,
    );
    expect(line).not.toContain('every year');
  });
});

describe('Hebrew event date line (054, D500)', () => {
  const HEBREW = /[א-ת]/;
  const timed = {
    allDay: false,
    start: '2030-12-05T18:00:00+02:00',
    end: '2030-12-05T20:00:00+02:00',
    timeZone: 'Asia/Jerusalem',
  };

  it('formats in he-IL, keeping the event zone and clock times', () => {
    const line = eventWhenLine(timed, NOW, 'he');
    expect(line).toMatch(HEBREW);
    expect(line).toContain('18:00');
    expect(line).toContain('20:00');
    expect(line).toContain('(Asia/Jerusalem)');
    expect(line).not.toContain('Thu');
    expect(line).not.toContain('Dec');
  });

  it('uses the event zone, not the server zone', () => {
    const line = eventWhenLine(
      { allDay: false, start: '2030-12-05T18:00:00Z', timeZone: 'America/New_York' },
      NOW,
      'he',
    );
    expect(line).toContain('13:00');
    expect(line).toContain('(America/New_York)');
  });

  it('English is the default and unchanged', () => {
    expect(eventWhenLine(timed, NOW, 'en')).toBe(eventWhenLine(timed, NOW));
  });

  it('an all-day range has no clock time', () => {
    const line = eventWhenLine(
      { allDay: true, start: '2030-12-05', end: '2030-12-07', timeZone: 'UTC' },
      NOW,
      'he',
    );
    expect(line).toMatch(HEBREW);
    expect(line).not.toMatch(/\d\d:\d\d/);
  });

  it('the yearly suffix is Hebrew', () => {
    const yearly = {
      ...timed,
      start: '2029-12-05T18:00:00+02:00',
      end: '2029-12-05T20:00:00+02:00',
      repeat: 'yearly' as const,
    };
    const line = eventWhenLine(yearly, NOW, 'he');
    expect(line).not.toContain('every year');
    expect(line).toMatch(/ · [א-ת]+/);
  });

  it('eventSummary takes the language and keeps "date · location"', () => {
    const out = eventSummary(
      { type: 'event', payload: { ...timed, location: ' Town Hall ' } },
      NOW,
      'he',
    );
    expect(out).toMatch(HEBREW);
    expect(out).toMatch(/ · Town Hall$/);
  });
});
