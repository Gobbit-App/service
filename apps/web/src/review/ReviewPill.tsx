import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { reviewCountQuery } from '../api/review';
import { APP_COPY } from '../app/app-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { deckHref } from '../ui/chip-order';
import { IconLink } from '../ui/buttons/IconLink';

/**
 * D107/D213: the review inbox icon with its count (named "Review · N") in the deck header. D198/FR-007: always shown to publishers (just "Review"
 * while the queue is empty) so the way into review never disappears.
 */
export function ReviewPill({ deckSlug }: { deckSlug: string }): ReactElement {
  const copy = APP_COPY[useFrameLanguage()];
  const { data } = useQuery(reviewCountQuery(deckSlug));
  // Proposals plus reported cards (064); either may be missing from older data.
  const count = (data?.count ?? 0) + (data?.reports ?? 0);
  return (
    <IconLink
      href={deckHref(deckSlug, 'review')}
      icon="inbox"
      label={count > 0 ? copy.reviewCount(count) : copy.review}
      className="review-pill"
    >
      {count > 0 && (
        <span className="review-pill__count" aria-hidden="true">
          {count}
        </span>
      )}
    </IconLink>
  );
}
