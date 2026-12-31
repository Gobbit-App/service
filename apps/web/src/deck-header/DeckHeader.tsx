import type { Category, DeckDetail } from '@gobbit/shared';
import { can } from '@gobbit/shared/authz';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState, type ReactElement } from 'react';
import { decksQuery } from '../api/queries';
import { APP_COPY } from '../app/app-copy';
import { getDeckHost } from '../app/host';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SEARCH_COPY } from '../search/search-copy';
import { IconButton } from '../ui/buttons/IconButton';
import { IconLink } from '../ui/buttons/IconLink';
import { deckHref, type ChipView } from '../ui/chip-order';
import { viewLabel } from '../ui/deck-views';
import { Icon } from '../ui/icons/Icon';
import { MoreMenu } from '../ui/MoreMenu';
import { NavLink } from '../ui/NavLink';
import { UI_COPY } from '../ui/ui-copy';
import { DECK_HEADER_COPY } from './deck-header-copy';
import { DeckWelcome, useWelcomeRetry } from './DeckWelcome';
import { SearchSheet } from './SearchSheet';
import { useConsentPending } from './use-consent-pending';
import { categorySwitchActions, deckSwitchActions } from './switcher-actions';
import { useSearchShortcut } from './use-search-shortcut';
import { readPendingDismissals } from './welcome-store';
import './deck-header.css';

/** What a card list (a view or search results) adds to the header. */
export interface DeckHeaderList {
  categories: readonly Category[];
  /** The list view on screen; null on search results. */
  view: ChipView | null;
  /** The query on screen (search results), '' elsewhere. */
  query: string;
  /** Runs a search (a trimmed, non-blank query). */
  onSearch: (q: string) => void;
}

/**
 * D380 (043): the deck pages' one-line header, a breadcrumb of deck / view, each with a caret
 * that switches it (D381), and a Search button that opens the search sheet (D382). Pages other
 * than the card lists show the deck crumb only.
 */
export function DeckHeader({
  deck,
  back,
  list,
}: {
  deck: DeckDetail;
  /** D200: one level up (`backTarget(screen)`); null on a deck host's main page. */
  back: string | null;
  list?: DeckHeaderList | null;
}): ReactElement {
  // On its own domain the deck is the whole site: nothing to switch to, no kind to tell apart.
  const onHost = getDeckHost() !== null;
  const communal = deck.kind === 'communal' && !onHost;
  const decks = useQuery({ ...decksQuery(), enabled: !onHost });
  const language = useFrameLanguage();
  const copy = DECK_HEADER_COPY[language];
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useSearchShortcut(Boolean(list) && !searchOpen, openSearch);
  useWelcomeRetry(deck);
  const consentPending = useConsentPending();
  const welcomeId = deck.welcome?.membershipId;
  const showWelcome = Boolean(
    list && welcomeId && !consentPending && !readPendingDismissals().includes(welcomeId),
  );

  const runSearch = (q: string) => {
    setSearchOpen(false);
    list?.onSearch(q);
  };

  return (
    <header className="app-header deck-header">
      {back !== null && (
        <IconLink
          href={back}
          icon="back"
          label={APP_COPY[language].back}
          className="app-header__back"
        />
      )}
      <nav className="deck-crumbs" aria-label={copy.breadcrumb}>
        <ol className="deck-crumbs__list">
          <li className="deck-crumbs__item deck-crumbs__item--deck">
            <h1 className="deck-crumbs__title">
              <NavLink href={deckHref(deck.slug)} className="deck-crumbs__deck">
                {communal && <Icon name="community" className="deck-crumbs__mark" />}
                <span className="deck-crumbs__name" dir="auto">
                  {deck.name}
                </span>
                {communal && (
                  <span className="deck-crumbs__kind">{UI_COPY[deck.language].communal}</span>
                )}
              </NavLink>
            </h1>
            {!onHost && (
              <MoreMenu
                actions={deckSwitchActions(decks.data ?? [], deck.slug, language)}
                label={copy.switchDeck}
                icon="caret-down"
                align="start"
                triggerClassName="deck-crumbs__caret"
              />
            )}
          </li>
          {list && (
            <li className="deck-crumbs__item deck-crumbs__item--view">
              <ViewSwitcher deck={deck} list={list} />
            </li>
          )}
        </ol>
      </nav>
      {list && (
        <IconButton icon="search" label={SEARCH_COPY[language].search} onClick={openSearch} />
      )}
      {showWelcome && <DeckWelcome deck={deck} setSearchOpen={setSearchOpen} />}
      {list && searchOpen && (
        <SearchSheet
          deckSlug={deck.slug}
          initialQuery={list.query}
          onSearch={runSearch}
          onClose={() => setSearchOpen(false)}
        />
      )}
    </header>
  );
}

/** The view crumb: its name and caret are one menu button listing the deck's views. */
function ViewSwitcher({ deck, list }: { deck: DeckDetail; list: DeckHeaderList }): ReactElement {
  const language = useFrameLanguage();
  const name = list.view
    ? viewLabel(list.view, list.categories, language)
    : SEARCH_COPY[language].search;
  const actions = categorySwitchActions(
    deck.slug,
    list.categories,
    list.view,
    {
      showArchived: can(deck.role, 'item.archive'),
      showLinks: can(deck.role, 'item.update'),
      showToCheck: can(deck.role, 'item.publish'),
    },
    language,
  );
  return (
    <MoreMenu
      actions={actions}
      label={DECK_HEADER_COPY[language].categoryLabel(name)}
      align="start"
      triggerClassName="deck-crumbs__view"
      trigger={
        <>
          <span className="deck-crumbs__view-name" dir="auto">
            {name}
          </span>
          <Icon name="caret-down" />
        </>
      }
    />
  );
}
