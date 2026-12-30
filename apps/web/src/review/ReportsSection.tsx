import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { ReportsList } from '@gobbit/shared/reports';
import { useOnline } from '../api/offline';
import { problemMessages } from '../api/problem-messages';
import { deckReportsQuery, useCloseReports } from '../api/reports';
import { reviewCountQuery } from '../api/review';
import { CardBar } from '../cards/CardBar';
import { REPORT_COPY } from '../cards/report-copy';
import { relativeTime } from '../lib/relative-time';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { IconLink } from '../ui/buttons/IconLink';
import { ErrorState } from '../ui/StatusViews';

type ReportedCard = ReportsList['data'][number];
type Reporter = ReportedCard['reports'][number]['reporter'];

const reporterName = (reporter: Reporter): string =>
  reporter.kind === 'member'
    ? reporter.name
    : reporter.kind === 'visitor'
      ? 'Visitor'
      : 'Former member';

/**
 * 064 (D634): cards with open reports, above the proposals; publishers only. Renders nothing while
 * there are none: the queue below owns the screen's empty state.
 */
export function ReportsSection({ deckSlug }: { deckSlug: string }): ReactElement | null {
  const reports = useQuery(deckReportsQuery(deckSlug));
  const count = useQuery(reviewCountQuery(deckSlug)).data?.reports;
  const close = useCloseReports(deckSlug);
  const online = useOnline();
  const offline = online ? null : 'needs a connection';

  if (!reports.data) {
    return reports.isError ? (
      <ErrorState message="Couldn't load the reports." onRetry={() => void reports.refetch()} />
    ) : null;
  }
  const { data: cards, truncated } = reports.data;
  // a failed close stays readable even when the refetch drops the last row (409)
  if (cards.length === 0 && !close.isError) return null;
  const now = new Date();
  // the list is capped, so only the count query knows the whole number when truncated
  const reported = truncated ? (count ?? `${cards.length}+`) : cards.length;

  return (
    <section className="review-queue" aria-label="Reports">
      {cards.length > 0 && <h2>Reports · {reported}</h2>}
      {close.isError && (
        <div className="form-error" role="alert">
          {problemMessages(close.error).map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}
      {cards.map(({ item, reports: open }) => (
        <article
          key={item.id}
          className="card review-card"
          aria-labelledby={`report-title-${item.id}`}
        >
          <p className="review-card__source">
            {open.length === 1 ? '1 open report' : `${open.length} open reports`}
          </p>
          <h2 className="card__title" id={`report-title-${item.id}`} dir="auto">
            {item.title}
          </h2>
          <ul className="report-list">
            {open.map((report) => (
              <li key={report.id}>
                <p className="review-card__held">{REPORT_COPY.en.reasons[report.reason]}</p>
                {report.note && (
                  <p className="report-list__note" dir="auto">
                    {report.note}
                  </p>
                )}
                <p className="review-card__source">
                  <bdi>{reporterName(report.reporter)}</bdi> ·{' '}
                  {relativeTime(new Date(report.createdAt), now)}
                </p>
              </li>
            ))}
          </ul>
          <CardBar>
            <ButtonRow>
              {(['fixed', 'dismissed'] as const).map((outcome) => {
                const label = outcome === 'fixed' ? 'Fixed' : 'Dismissed';
                return (
                  <Button
                    key={outcome}
                    icon={outcome === 'fixed' ? 'check' : 'close'}
                    label={label}
                    aria-label={`${label}: ${item.title}`}
                    variant={outcome === 'fixed' ? 'primary' : 'ghost'}
                    className="report-card__close"
                    disabled={close.isPending}
                    disabledReason={offline}
                    onClick={() => close.mutate({ itemId: item.id, outcome })}
                  />
                );
              })}
            </ButtonRow>
            <IconLink
              href={item.href}
              icon="external"
              label={`Open card: ${item.title}`}
              tip="Open card"
            />
          </CardBar>
        </article>
      ))}
      {truncated && (
        <p className="muted">Showing the most recently reported cards; more are waiting.</p>
      )}
    </section>
  );
}
