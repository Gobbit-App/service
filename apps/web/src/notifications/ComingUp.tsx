import { useId, type ReactElement } from 'react';
import { formatEventStatus } from '@gobbit/shared/event-time';
import type { ComingUpEntry } from '@gobbit/shared/reminders';
import { getDeckHost } from '../app/host';
import { EVENT_CARD_COPY } from '../event-cards/event-card-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { deviceTimeZone } from '../lib/device-time-zone';
import { useMinuteClock } from '../lib/use-minute-clock';
import { NavLink } from '../ui/NavLink';
import { NOTIFICATIONS_COPY } from './notifications-copy';

function Entry({
  entry,
  now,
  viewerTimeZone,
}: {
  entry: ComingUpEntry;
  now: Date;
  viewerTimeZone: string;
}): ReactElement {
  const language = useFrameLanguage();
  const eventCopy = EVENT_CARD_COPY[language];
  const when = formatEventStatus(entry, now, viewerTimeZone, {
    now,
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    labels: eventCopy.status,
    zoneSuffix: eventCopy.zoneSuffix,
  });
  return (
    <li>
      <NavLink href={`/i/${encodeURIComponent(entry.itemId)}`} className="notifications-entry">
        <span className="notifications-entry__title">
          <bdi>{entry.title}</bdi>
        </span>
        <span className="notifications-entry__meta">
          {getDeckHost() ? when : NOTIFICATIONS_COPY[language].withDeck(entry.deck.name, when)}
        </span>
        {entry.location && (
          <span className="notifications-entry__meta">
            <bdi>{entry.location}</bdi>
          </span>
        )}
      </NavLink>
    </li>
  );
}

/**
 * 042 (T073, D366): events whose first notice has fired and that haven't ended, soonest first.
 * Hidden when empty; the bell never counts them.
 */
export function ComingUp({
  entries,
  viewerTimeZone = deviceTimeZone(),
}: {
  entries: readonly ComingUpEntry[];
  /** Tests pin the zone. */
  viewerTimeZone?: string;
}): ReactElement | null {
  const headingId = useId();
  const copy = NOTIFICATIONS_COPY[useFrameLanguage()];
  const now = useMinuteClock();
  if (entries.length === 0) return null;
  return (
    <section className="notifications-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{copy.comingUp}</h2>
      <ul className="notifications-list">
        {entries.map((entry) => (
          <Entry key={entry.itemId} entry={entry} now={now} viewerTimeZone={viewerTimeZone} />
        ))}
      </ul>
    </section>
  );
}
