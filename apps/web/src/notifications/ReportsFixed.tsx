import { useQuery } from '@tanstack/react-query';
import { useId, type ReactElement } from 'react';
import type { ReportFixedEntry } from '@gobbit/shared/reminders';
import { decksQuery } from '../api/queries';
import { getDeckHost } from '../app/host';
import { REPORT_COPY } from '../cards/report-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { NavLink } from '../ui/NavLink';

/** 064 (D639): your reports curators fixed lately. The deck's name comes from the deck list. */
export function ReportsFixed({ entries }: { entries: readonly ReportFixedEntry[] }): ReactElement {
  const headingId = useId();
  const copy = REPORT_COPY[useFrameLanguage()];
  const decks = useQuery(decksQuery()).data;
  return (
    <section className="notifications-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{copy.fixedHeading}</h2>
      <ul className="notifications-list">
        {entries.map((entry) => {
          const deck = decks?.find((d) => d.slug === entry.deckSlug);
          return (
            <li key={entry.reportId}>
              <NavLink
                href={`/i/${encodeURIComponent(entry.itemId)}`}
                className="notifications-entry"
              >
                <span className="notifications-entry__title">
                  <bdi>{entry.title}</bdi>
                </span>
                <span className="notifications-entry__meta">
                  {deck && !getDeckHost() && (
                    <>
                      <bdi>{deck.name}</bdi>
                      {' · '}
                    </>
                  )}
                  {copy.fixedNotice}
                </span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
