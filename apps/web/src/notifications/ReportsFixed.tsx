import { useQuery } from '@tanstack/react-query';
import { useId, type ReactElement } from 'react';
import { frameOf } from '@gobbit/shared/i18n';
import type { ReportFixedEntry } from '@gobbit/shared/reminders';
import { decksQuery } from '../api/queries';
import { REPORT_COPY } from '../cards/report-copy';
import { NavLink } from '../ui/NavLink';

/** 064 (D639): your reports curators fixed lately. Name and language come from the deck list. */
export function ReportsFixed({ entries }: { entries: readonly ReportFixedEntry[] }): ReactElement {
  const headingId = useId();
  const decks = useQuery(decksQuery()).data;
  return (
    <section className="notifications-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{REPORT_COPY.en.fixedHeading}</h2>
      <ul className="notifications-list">
        {entries.map((entry) => {
          const deck = decks?.find((d) => d.slug === entry.deckSlug);
          const language = deck?.language ?? 'en';
          const { lang, dir } = frameOf(language);
          return (
            <li key={entry.reportId}>
              <NavLink
                href={`/i/${encodeURIComponent(entry.itemId)}`}
                className="notifications-entry"
              >
                <span className="notifications-entry__title" lang={lang} dir={dir}>
                  <bdi>{entry.title}</bdi>
                </span>
                <span className="notifications-entry__meta" lang={lang} dir={dir}>
                  {deck && (
                    <>
                      <bdi>{deck.name}</bdi>
                      {' · '}
                    </>
                  )}
                  {REPORT_COPY[language].fixedNotice}
                </span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
