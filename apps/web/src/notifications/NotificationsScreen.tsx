import { useQuery } from '@tanstack/react-query';
import { useId, type ReactElement } from 'react';
import type { PendingItem } from '@gobbit/shared/reminders';
import { isNetworkError } from '../api/network-state';
import { useOnline } from '../api/offline';
import { pendingQuery } from '../api/pending';
import { useFrameLanguage } from '../i18n/reader-frame';
import { NavLink } from '../ui/NavLink';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { ComingUp } from './ComingUp';
import { ReportsFixed } from './ReportsFixed';
import { NOTIFICATIONS_COPY } from './notifications-copy';
import { pendingEntryMeta } from './pending-entry';
import './notifications.css';

function Entry({
  entry,
  section,
}: {
  entry: PendingItem;
  section: 'waiting' | 'upcoming';
}): ReactElement {
  const meta = pendingEntryMeta(entry, section, undefined, undefined, useFrameLanguage());
  return (
    <li>
      <NavLink href={`/i/${encodeURIComponent(entry.itemId)}`} className="notifications-entry">
        <span className="notifications-entry__title">
          <bdi>{entry.title}</bdi>
        </span>
        <span
          className={
            meta.overdue
              ? 'notifications-entry__meta notifications-entry__meta--overdue'
              : 'notifications-entry__meta'
          }
        >
          {meta.text}
        </span>
      </NavLink>
    </li>
  );
}

function Section({
  title,
  entries,
  section,
}: {
  title: string;
  entries: PendingItem[];
  section: 'waiting' | 'upcoming';
}): ReactElement {
  const headingId = useId();
  return (
    <section className="notifications-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <ul className="notifications-list">
        {entries.map((entry) => (
          <Entry key={entry.itemId} entry={entry} section={section} />
        ))}
      </ul>
    </section>
  );
}

/**
 * 037 (D298, FR-021–FR-023): what is waiting on you across your decks, then your reminders that
 * aren't showing yet, with the events coming up between them (042, D366),
 * and last your reports that were fixed (064, D639). Offline it shows the last known list (persisted query cache) with a note.
 */
export function NotificationsScreen(): ReactElement {
  const pending = useQuery(pendingQuery());
  const online = useOnline();
  const copy = NOTIFICATIONS_COPY[useFrameLanguage()];

  if (pending.isPending) return <LoadingState label={copy.loading} />;
  if (!pending.data) {
    return (
      <ErrorState
        message={isNetworkError(pending.error) ? copy.offline : copy.loadFailed}
        onRetry={() => void pending.refetch()}
      />
    );
  }

  const { items, upcoming } = pending.data;
  // A list persisted before 042 has no `comingUp`, before 064 no `reportsFixed`.
  const comingUp = pending.data.comingUp ?? [];
  const reportsFixed = pending.data.reportsFixed ?? [];
  const stale = !online || (pending.isError && isNetworkError(pending.error));
  return (
    <>
      {stale && (
        <p className="notifications-offline" role="status">
          {copy.stale}
        </p>
      )}
      {items.length > 0 ? (
        <Section title={copy.waiting} entries={items} section="waiting" />
      ) : (
        <EmptyState title={copy.nothingWaiting} />
      )}
      <ComingUp entries={comingUp} />
      {upcoming.length > 0 && (
        <Section title={copy.upcoming} entries={upcoming} section="upcoming" />
      )}
      {reportsFixed.length > 0 && <ReportsFixed entries={reportsFixed} />}
    </>
  );
}
