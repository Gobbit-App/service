import type { Deck } from '@gobbit/shared';
import { initialsFor } from '@gobbit/shared/avatar';
import { can } from '@gobbit/shared/authz';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { AboutSheet } from '../about/AboutSheet';
import { meQuery } from '../api/queries';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ALL_CATEGORIES } from '../browse/browse-params';
import { BrowseButton } from '../items/BrowseButton';
import { NotificationsBell } from '../notifications/NotificationsBell';
import { ReviewPill } from '../review/ReviewPill';
import { IconButton } from '../ui/buttons/IconButton';
import { deckHref } from '../ui/chip-order';
import { MoreMenu } from '../ui/MoreMenu';
import { useNavigateHref } from '../ui/NavLink';
import { APP_COPY } from './app-copy';
import { createActions } from './create-actions';
import { menuActions } from './deck-menu-actions';
import { usePendingUpdate } from './sw-update-store';

type BarDeck = Pick<Deck, 'slug' | 'role' | 'isDefault'>;

/**
 * D274 / ADR-067: the fixed bottom bar of signed-in pages: ⋯ menu | Browse, Review, bell | +
 * (the bell is on every bar page, 037 D298).
 * Deck pages pass `deck` (the + is the create menu, held = new card, D275); the deck list passes
 * `onNewDeck` (D279); `/settings` passes neither (no +). The spacer keeps the last content clear.
 */
export function BottomBar({
  deck,
  browseC,
  onNewDeck,
}: {
  deck?: BarDeck;
  /** Category Browse opens on (D277); null/undefined = All. */
  browseC?: string | null;
  onNewDeck?: () => void;
}): ReactElement {
  const me = useQuery(meQuery());
  const navigate = useNavigateHref();
  const [aboutOpen, setAboutOpen] = useState(false);
  const applyUpdate = usePendingUpdate();
  const language = useFrameLanguage();
  const copy = APP_COPY[language];

  const menu = menuActions({
    deck,
    isPlatformAdmin: me.data?.isPlatformAdmin ?? false,
    email: me.data?.user.email,
    onAbout: () => setAboutOpen(true),
    me: me.data && {
      id: me.data.user.id,
      initials: initialsFor({ ...me.data.profile, fallback: me.data.user.email }),
      name: [me.data.profile.firstName, me.data.profile.lastName].filter(Boolean).join(' ') || null,
      username: me.data.profile.username,
      photo: me.data.profile.avatar,
    },
    onUpdate: applyUpdate,
    language,
  });
  const create = deck ? createActions(deck, language) : [];
  const review = deck !== undefined && !deck.isDefault && can(deck.role, 'item.publish');

  return (
    <>
      <div className="bottom-bar__spacer" aria-hidden="true" />
      <nav className="bottom-bar" aria-label={deck ? copy.deckActions : copy.actions}>
        <MoreMenu actions={menu} label={copy.menu} icon="more" className="bottom-bar__menu" />
        <div className="bottom-bar__main">
          {deck && <BrowseButton deckSlug={deck.slug} c={browseC ?? ALL_CATEGORIES} />}
          {review && <ReviewPill deckSlug={deck.slug} />}
          <NotificationsBell />
        </div>
        {deck && create.length > 0 && (
          <MoreMenu
            actions={create}
            label={copy.add}
            icon="plus"
            className="bottom-bar__add"
            triggerClassName="bottom-bar__plus"
            onLongPress={() => navigate(deckHref(deck.slug, 'new'))}
          />
        )}
        {!deck && onNewDeck && (
          <IconButton
            icon="plus"
            label={copy.newDeck}
            className="bottom-bar__plus bottom-bar__add"
            onClick={onNewDeck}
          />
        )}
      </nav>
      {aboutOpen && <AboutSheet onClose={() => setAboutOpen(false)} />}
    </>
  );
}
