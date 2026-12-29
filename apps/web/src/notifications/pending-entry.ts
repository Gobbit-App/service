import type { Language } from '@gobbit/shared/i18n';
import type { PendingItem } from '@gobbit/shared/reminders';
import { REMINDER_COPY } from '../reminders/reminder-copy';
import { formatDuration, formatWhen } from '../reminders/reminder-status';
import { NOTIFICATIONS_COPY } from './notifications-copy';

export type EntryMeta = { text: string; overdue: boolean };

/**
 * 037 (D298): the line under an entry on /notifications. Waiting entries say how long is left (or
 * how late it is); Upcoming ones say when they show and when they are due. The deck name leads.
 */
export function pendingEntryMeta(
  entry: PendingItem,
  section: 'waiting' | 'upcoming',
  now: Date = new Date(),
  timeZone?: string,
  language: Language = 'en',
): EntryMeta {
  const copy = NOTIFICATIONS_COPY[language];
  const reminder = REMINDER_COPY[language];
  const deck = entry.deck.name;
  const due = formatWhen(entry.deadline, timeZone);
  if (section === 'upcoming') {
    return {
      text: copy.withDeck(deck, copy.shows(formatWhen(entry.revealAt, timeZone), due)),
      overdue: false,
    };
  }
  const left = Date.parse(entry.deadline) - now.getTime();
  if (entry.overdue || left <= 0) {
    const line = reminder.overdue(formatDuration(left, reminder));
    return { text: copy.withDeck(deck, line), overdue: true };
  }
  const line = reminder.dueIn(formatDuration(left, reminder), due);
  return { text: copy.withDeck(deck, line), overdue: false };
}
