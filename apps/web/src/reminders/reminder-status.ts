import type { ReminderState } from '@gobbit/shared';
import { REMINDER_COPY, type ReminderCopy } from './reminder-copy';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type StatusTone = 'normal' | 'warning' | 'muted';

export type ReminderStatusCopy = { text: string; tone: StatusTone };

/** "45 minutes", "3 hours", "2 days": the largest whole unit (at least 1 minute). */
export function formatDuration(ms: number, copy: ReminderCopy = REMINDER_COPY.en): string {
  const abs = Math.abs(ms);
  if (abs >= 2 * DAY) return copy.days(Math.floor(abs / DAY));
  if (abs >= HOUR) return copy.hours(Math.floor(abs / HOUR));
  return copy.minutes(Math.max(1, Math.floor(abs / MINUTE)));
}

/** "Tue 5 Nov 2026, 09:00" in the viewer's zone (or `timeZone` for tests). */
export function formatWhen(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')}`;
}

/**
 * contracts/web-ui.md: the line on a reminder card. `nameOf` resolves the dismisser (`copy.you`
 * for the viewer); a resolution follows the outcome after " · ".
 */
export function reminderStatus(
  reminder: ReminderState,
  nameOf: (userId: string | null) => string,
  copy: ReminderCopy,
  now: Date = new Date(),
  timeZone?: string,
): ReminderStatusCopy {
  const closed = (line: (name: string) => string): ReminderStatusCopy => {
    const text = line(nameOf(reminder.dismissedBy));
    const { resolution } = reminder;
    return { text: resolution ? copy.withResolution(text, resolution) : text, tone: 'muted' };
  };

  if (reminder.state === 'done') return closed(copy.doneBy);
  if (reminder.state === 'dismissed') return closed(copy.dismissedBy);

  const due = formatWhen(reminder.deadline, timeZone);
  if (reminder.hidden) {
    return { text: copy.showsOn(formatWhen(reminder.revealAt, timeZone), due), tone: 'muted' };
  }
  const left = Date.parse(reminder.deadline) - now.getTime();
  if (left <= 0) return { text: copy.overdue(formatDuration(left, copy)), tone: 'warning' };
  return { text: copy.dueIn(formatDuration(left, copy), due), tone: 'normal' };
}
