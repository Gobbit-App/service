import { allDayDates, eventPhase, type EventSpan } from './phase';
import { parseIsoDate, wallClockAt, zoneOffsetMs } from './zoned';

const DEFAULT_LOCALE = 'en-GB';
const formatCache = new Map<string, Intl.DateTimeFormat>();

function fmt(
  locale: string,
  key: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const cacheKey = `${locale}|${key}`;
  let f = formatCache.get(cacheKey);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    formatCache.set(cacheKey, f);
  }
  return f;
}

const toDate = (d: Date | string): Date => (typeof d === 'string' ? new Date(d) : d);

/** "Thu 3 Dec" (plus the year when it isn't `currentYear`). */
function dateLabel(
  instant: Date,
  timeZone: string,
  currentYear?: number,
  locale = DEFAULT_LOCALE,
): string {
  const withYear = currentYear !== undefined && wallClockAt(instant, timeZone).year !== currentYear;
  const options: Intl.DateTimeFormatOptions = {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  };
  return fmt(locale, `d|${timeZone}|${withYear}`, options).format(instant).replace(/,/g, '');
}

/** "18:00". */
function timeLabel(instant: Date, timeZone: string, locale = DEFAULT_LOCALE): string {
  return fmt(locale, `t|${timeZone}`, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);
}

/** A calendar date (`YYYY-MM-DD`) as "Thu 3 Dec"; dates carry no zone (D357). */
function isoDateLabel(date: string, currentYear?: number, locale = DEFAULT_LOCALE): string {
  const p = parseIsoDate(date);
  if (!p) return date;
  return dateLabel(new Date(Date.UTC(p.year, p.month - 1, p.day, 12)), 'UTC', currentYear, locale);
}

/** "Asia/Jerusalem" → "Jerusalem". */
export function zoneCity(timeZone: string): string {
  const last = timeZone.split('/').pop() ?? timeZone;
  return last.replace(/_/g, ' ');
}

export interface EventWhen {
  /** Start date as the viewer reads it ("Thu 3 Dec"). */
  date: string;
  /** Start time in the viewer's zone; null for all-day events. */
  time: string | null;
  /** End as shown after the start ("20:00", "Fri 4 Dec, 02:00", "Sat 5 Dec"); null when none. */
  until: string | null;
  /** The whole span: "Thu 3 Dec, 18:00–20:00", "Thu 3 – Sat 5 Dec". */
  range: string;
  /** "16:00 Jerusalem time" when the event's zone shows a different time; null otherwise. */
  zoneNote: string | null;
}

export interface EventStatusLabels {
  ended: (date: string) => string;
  now: string;
  nowUntil: (until: string) => string;
  today: (when: string) => string;
  tomorrow: (when: string) => string;
  inDays: (days: number, when: string) => string;
}

const EN_STATUS_LABELS: EventStatusLabels = {
  ended: (date) => `Ended · ${date}`,
  now: 'Happening now',
  nowUntil: (until) => `Happening now · until ${until}`,
  today: (when) => `Today · ${when}`,
  tomorrow: (when) => `Tomorrow · ${when}`,
  inDays: (days, when) => `In ${days} days · ${when}`,
};

export interface FormatOptions {
  /** Adds the year to dates outside the current year. */
  now?: Date;
  /** Whether a timed event without an explicit end shows its default end (default false). */
  showDefaultEnd?: boolean;
  /** Set when the payload had no `end` (the span then ends after the default length). */
  hasEnd?: boolean;
  /** BCP 47 locale for dates and times (default `en-GB`). */
  locale?: string;
  /** Text for the zone note, given the city (default "<city> time"); callers pass translated copy. */
  zoneSuffix?: (city: string) => string;
  /** Words of the status line (default English). */
  labels?: EventStatusLabels;
}

/**
 * D367: an event's date and time for a viewer. Timed events are shown in `viewerTimeZone` with the
 * event's zone noted when its clock differs; all-day events show their own dates to everyone.
 * Public pages call it with the event's own zone (absolute form only).
 */
export function formatEventWhen(
  span: EventSpan,
  viewerTimeZone: string,
  options: FormatOptions = {},
): EventWhen {
  const locale = options.locale ?? DEFAULT_LOCALE;
  const dl = (d: Date, tz: string, y?: number) => dateLabel(d, tz, y, locale);
  const tl = (d: Date, tz: string) => timeLabel(d, tz, locale);
  const currentYear = options.now ? wallClockAt(options.now, viewerTimeZone).year : undefined;

  if (span.allDay) {
    const { first, last } = allDayDates(span);
    const date = isoDateLabel(first, currentYear, locale);
    if (first === last) return { date, time: null, until: null, range: date, zoneNote: null };
    const lastLabel = isoDateLabel(last, currentYear, locale);
    const [fy, fm] = first.split('-');
    const [ly, lm] = last.split('-');
    const noYear = date.replace(/\s\d{4}$/, '');
    // Drop the month word only when it comes last: month-first locales end in the day number.
    const shortFirst = fy === ly && fm === lm ? noYear.replace(/\s[^\s\d]+$/, '') : noYear;
    const range = fy === ly ? `${shortFirst} – ${lastLabel}` : `${date} – ${lastLabel}`;
    return { date, time: null, until: lastLabel, range, zoneNote: null };
  }

  const start = toDate(span.startsAt);
  const end = toDate(span.endsAt);
  const date = dl(start, viewerTimeZone, currentYear);
  const time = tl(start, viewerTimeZone);
  const showEnd = options.hasEnd !== false || options.showDefaultEnd === true;
  let until: string | null = null;
  if (showEnd) {
    const sameDay = dl(end, viewerTimeZone) === dl(start, viewerTimeZone);
    until = sameDay
      ? tl(end, viewerTimeZone)
      : `${dl(end, viewerTimeZone, currentYear)}, ${tl(end, viewerTimeZone)}`;
  }
  const range = until ? `${date}, ${time}–${until}` : `${date}, ${time}`;
  const differs =
    viewerTimeZone !== span.timeZone &&
    zoneOffsetMs(start.getTime(), viewerTimeZone) !== zoneOffsetMs(start.getTime(), span.timeZone);
  const zoneNote = differs
    ? `${tl(start, span.timeZone)} ${options.zoneSuffix?.(zoneCity(span.timeZone)) ?? `${zoneCity(span.timeZone)} time`}`
    : null;
  return { date, time, until, range, zoneNote };
}

/** "Thu 3 Dec, 18:00–20:00 (Asia/Jerusalem)" / "Thu 3 – Sat 5 Dec": public pages, share previews, push. */
export function formatEventAbsolute(span: EventSpan, options: FormatOptions = {}): string {
  const when = formatEventWhen(span, span.timeZone, options);
  return span.allDay ? when.range : `${when.range} (${span.timeZone})`;
}

/** D367: the card's status line ("In 3 days · Thu 3 Dec, 18:00", "Happening now · until 20:00"). */
export function formatEventStatus(
  span: EventSpan,
  now: Date,
  viewerTimeZone: string,
  options: FormatOptions = {},
): string {
  const { phase, days } = eventPhase(span, now, viewerTimeZone);
  const when = formatEventWhen(span, viewerTimeZone, { ...options, now });
  const at = when.time ?? when.range;
  const labels = options.labels ?? EN_STATUS_LABELS;
  switch (phase) {
    case 'ended':
      return labels.ended(when.date);
    case 'now':
      return when.until ? labels.nowUntil(when.until) : labels.now;
    case 'today':
      return labels.today(span.allDay ? when.range : at);
    case 'tomorrow':
      return labels.tomorrow(span.allDay ? when.range : at);
    default: {
      const full = span.allDay ? when.range : `${when.date}, ${at}`;
      return days > 7 ? full : labels.inDays(days, full);
    }
  }
}
