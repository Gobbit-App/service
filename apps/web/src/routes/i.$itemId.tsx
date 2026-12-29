import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { categoriesQuery, deckQuery, itemQuery } from '../api/queries';
import { AppHeader } from '../app/AppHeader';
import { backTarget } from '../app/back-target';
import { Card } from '../cards/Card';
import { CardActionBar } from '../cards/CardActionBar';
import { DECK_HEADER_COPY } from '../deck-header/deck-header-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { accessErrorCopy, isRetryable } from '../lib/access-copy';
import { canReviewOnCard, ProposalReview } from '../review/ProposalReview';
import { parseCardSearch } from '../saved/saved-search';
import { deckHref } from '../ui/chip-order';
import { NavLink, useNavigateHref } from '../ui/NavLink';
import { ErrorState, LoadingState } from '../ui/StatusViews';

/** P3.2: a single card (the target of shared links) with its deck as context. */
export const Route = createFileRoute('/i/$itemId')({
  validateSearch: parseCardSearch,
  component: ItemPage,
});

function ItemPage() {
  const { itemId } = Route.useParams();
  const { back } = Route.useSearch();
  const item = useQuery(itemQuery(itemId));
  const deckId = item.data?.deckId;
  const deck = useQuery({ ...deckQuery(deckId ?? ''), enabled: deckId !== undefined });
  const categories = useQuery({ ...categoriesQuery(deckId ?? ''), enabled: deckId !== undefined });
  const navigate = useNavigateHref();
  const language = useFrameLanguage();
  const copy = DECK_HEADER_COPY[language];

  if (item.isPending) return <LoadingState label={copy.loadingCard} />;
  // D132: a deleted card (still in this device's cache after Delete) is unavailable too
  const deleted = item.data?.deletedAt !== undefined;
  if ((item.isError && !item.data) || deleted) {
    return (
      <main className="page">
        <ErrorState
          title={copy.cardUnavailable}
          message={deleted ? copy.cardDeleted : accessErrorCopy(item.error, 'card', language)}
          onRetry={!deleted && isRetryable(item.error) ? () => void item.refetch() : undefined}
        />
      </main>
    );
  }

  const deckSlug = deck.data?.slug ?? item.data.deckId;
  const backHref = backTarget({ kind: 'card', deckSlug, back });
  const [moreBefore, moreAfter] = copy.moreFrom.split('{name}');
  return (
    <>
      <AppHeader title={deck.data?.name ?? copy.card} back={backHref} />
      <main className="page">
        {deck.data && canReviewOnCard(item.data, deck.data.role) && (
          <ProposalReview item={item.data} deck={deck.data} />
        )}
        <Card
          item={item.data}
          deckSlug={deckSlug}
          categories={categories.data ?? []}
          linkTitle={false}
          actions={
            deck.data && (
              <CardActionBar
                item={item.data}
                deckSlug={deckSlug}
                role={deck.data.role}
                deck={deck.data}
                onDone={(action) => {
                  // D146, D672: back one level, where the toast offers Undo
                  if (action === 'archive' || action === 'delete') navigate(backHref);
                }}
              />
            )
          }
        />
        <p className="page__back">
          <NavLink href={deckHref(deckSlug)}>
            {deck.data ? (
              <>
                {moreBefore}
                <bdi>{deck.data.name}</bdi>
                {moreAfter}
              </>
            ) : (
              copy.moreFromThisDeck
            )}
          </NavLink>
        </p>
      </main>
    </>
  );
}
