import { useQuery } from '@tanstack/react-query';
import {
  createFileRoute,
  Outlet,
  useLocation,
  useNavigate,
  useSearch,
} from '@tanstack/react-router';
import { useCallback, useEffect, useRef } from 'react';
import { isApiError } from '../api/api-error';
import { useOnline } from '../api/offline';
import { markOwnDeckNoteDone } from '../api/own-deck-note';
import { categoriesQuery, configQuery, deckQuery, decksQuery, meQuery } from '../api/queries';
import { followHandoff, handoffUrl } from '../app/handoff';
import { backTarget } from '../app/back-target';
import { BottomBar } from '../app/BottomBar';
import { isSearchPath, showsListTools } from '../app/list-tools';
import { accessErrorCopy, isRetryable } from '../lib/access-copy';
import { writeLastDeck } from '../lib/last-deck';
import { categoryFromFilter, isBrowsePath } from '../browse/browse-params';
import { shouldShowHint } from '../browse/hint-store';
import { DECK_HEADER_COPY } from '../deck-header/deck-header-copy';
import { DeckHeader } from '../deck-header/DeckHeader';
import { OwnDeckNote } from '../deck-header/OwnDeckNote';
import { OwnDeckNoteSlot } from '../deck-header/own-deck-note-slot';
import { SecondStepNote } from '../deck-header/SecondStepNote';
import { useConsentPending } from '../deck-header/use-consent-pending';
import { useOwnDeckNote } from '../deck-header/use-own-deck-note';
import { readPendingDismissals } from '../deck-header/welcome-store';
import { useFrameLanguage } from '../i18n/reader-frame';
import { parseSearchParams } from '../search/search-params';
import { viewFromPath } from '../ui/chip-order';
import { ErrorState, LoadingState } from '../ui/StatusViews';

/**
 * Deck layout (D65): the breadcrumb header (D380), the selected page and the bottom bar (D274).
 * Browse and the new-card composer render without it (D139, D300); the view switcher and Search
 * show only on the card lists, not on pages like Your shares or Review (`showsListTools`).
 */
export const Route = createFileRoute('/d/$slug')({
  component: DeckLayout,
});

/** The retry's verdict: true drops the pending entry (sent, or refused as malformed), false keeps it. */
const sendOwnDeckNoteDone = (action: 'opened' | 'dismissed') =>
  markOwnDeckNoteDone(action).then(
    () => true,
    (error: unknown) => isApiError(error) && error.status === 400,
  );

function DeckLayout() {
  const { slug } = Route.useParams();
  const language = useFrameLanguage();
  const copy = DECK_HEADER_COPY[language];
  const deck = useQuery(deckQuery(slug));
  const categories = useQuery(categoriesQuery(slug));
  const { pathname } = useLocation();
  const deckSlug = deck.data?.slug;
  const adding = pathname.endsWith('/new');
  const searching = isSearchPath(pathname);
  const listTools = showsListTools(pathname);
  const browsing = isBrowsePath(pathname);
  const view = viewFromPath(pathname)?.view ?? null;
  // D277: Browse opens on the list's category, or All from any other deck page.
  const browseC = view ? categoryFromFilter(view) : null;
  const { q, mode } = parseSearchParams(useSearch({ strict: false }));
  const routerNavigate = useNavigate();
  const me = useQuery(meQuery());
  const config = useQuery(configQuery());
  const online = useOnline();
  const consentPending = useConsentPending();
  const mainRef = useRef<HTMLElement>(null);
  const welcomeId = deck.data?.welcome?.membershipId;
  const { show: showNote } = useOwnDeckNote({
    slug,
    userId: me.data?.user.id ?? '',
    // The latch decides once, so it waits for what the consent rule reads.
    ownDeckNote: me.data && config.data ? deck.data?.ownDeckNote : undefined,
    isFetchedAfterMount: deck.isFetchedAfterMount,
    online,
    today: new Date(),
    consentPending,
    hasWelcome: Boolean(welcomeId),
    welcomeDismissalPending: welcomeId !== undefined && readPendingDismissals().includes(welcomeId),
    inBrowse: browsing,
    hintDue: shouldShowHint(),
    sendDone: sendOwnDeckNoteDone,
  });
  // 072: one strip at a time; the missing second step goes first.
  const note = deck.data?.heldRole ? (
    <SecondStepNote deck={deck.data} />
  ) : showNote && me.data && deck.data ? (
    <OwnDeckNote deck={deck.data} userId={me.data.user.id} contentRef={mainRef} />
  ) : null;

  // D382: a search from the sheet opens `/d/$slug/search?q=`, refining one replaces it.
  const onSearch = useCallback(
    (next: string) => {
      void routerNavigate({
        to: '/d/$slug/search',
        params: { slug },
        search: { q: next, mode },
        replace: searching,
      });
    },
    [routerNavigate, slug, mode, searching],
  );

  useEffect(() => {
    if (deckSlug) writeLastDeck(deckSlug);
  }, [deckSlug]);

  // FR-015, US4-3: a deck with its own domain is opened there, not on main.
  // The deck itself answers 404 on main once it has a domain, so its list entry carries the link.
  const lookup = deck.isError && !deck.data;
  const listed = useQuery({ ...decksQuery(), enabled: lookup });
  const known = deck.data ?? listed.data?.find((d) => d.slug === slug || d.id === slug);
  const target = known ? handoffUrl(known) : null;
  const handedOff = useRef(false);
  useEffect(() => {
    if (!target || !known || handedOff.current) return;
    handedOff.current = true;
    followHandoff(known, target, pathname);
  }, [target, known, pathname]);

  if (deck.isPending || target || (lookup && listed.isPending))
    return <LoadingState label={copy.loadingDeck} />;
  if (deck.isError && !deck.data) {
    return (
      <main className="page">
        <ErrorState
          title={copy.deckUnavailable}
          message={accessErrorCopy(deck.error, 'deck', language)}
          onRetry={isRetryable(deck.error) ? () => void deck.refetch() : undefined}
        />
      </main>
    );
  }

  // D139 / D300: Browse and the card composer are full screen; the deck chrome steps aside.
  if (adding) return <Outlet />;
  if (browsing) {
    return (
      <OwnDeckNoteSlot.Provider value={note}>
        <Outlet />
      </OwnDeckNoteSlot.Provider>
    );
  }

  return (
    <>
      <DeckHeader
        deck={deck.data}
        back={backTarget(
          view?.kind === 'all' ? { kind: 'deck' } : { kind: 'deck-page', deckSlug: slug },
        )}
        list={
          listTools
            ? {
                categories: categories.data ?? [],
                view,
                query: searching ? q : '',
                onSearch,
              }
            : null
        }
      />
      {note}
      <main className="page" ref={mainRef}>
        <Outlet />
      </main>
      <BottomBar deck={deck.data} browseC={browseC} />
    </>
  );
}
