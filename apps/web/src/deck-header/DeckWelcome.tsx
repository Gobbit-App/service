import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useRef, type ReactElement, type ReactNode } from 'react';
import type { DeckDetail } from '@gobbit/shared';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { frameOf } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { dismissWelcome } from '../api/deck-welcome';
import { categoriesQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';
import { ALL_CATEGORIES, fromListState } from '../browse/browse-params';
import { withLayer } from '../browse/browse-layer';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import {
  addPendingDismissal,
  readPendingDismissals,
  removePendingDismissal,
} from './welcome-store';
import { WELCOME_COPY } from './welcome-copy';

/** Puts the isolated name where the copy's `{name}` slot is. */
function withName(template: string, name: string): ReactNode[] {
  const [before = '', after = ''] = template.split('{name}');
  return [before, <bdi key="name">{name}</bdi>, after];
}

/** D481: one DELETE; the id stays pending on any failure that a retry could fix. */
async function sendDismissal(deckId: string, membershipId: string): Promise<void> {
  // The route takes no membership id, so a stale retry must not act for whoever is signed in now.
  if (!readPendingDismissals().includes(membershipId)) return;
  try {
    await dismissWelcome(deckId);
    removePendingDismissal(membershipId);
  } catch (error) {
    if (isApiError(error) && error.status === 404) removePendingDismissal(membershipId);
    else
      window.addEventListener('online', () => void sendDismissal(deckId, membershipId), {
        once: true,
      });
  }
}

/** D481/FR-011: re-sends a dismissal this device holds when the deck opens (a failed send retries itself when the browser comes online). */
export function useWelcomeRetry(deck: DeckDetail): void {
  const membershipId = deck.welcome?.membershipId;
  const deckId = deck.id;
  useEffect(() => {
    if (membershipId && readPendingDismissals().includes(membershipId)) {
      void sendDismissal(deckId, membershipId);
    }
  }, [deckId, membershipId]);
}

function dismiss(queryClient: QueryClient, deck: DeckDetail): void {
  const membershipId = deck.welcome?.membershipId;
  queryClient.setQueryData<DeckDetail>(queryKeys.deck(deck.slug), (prev) =>
    prev ? { ...prev, welcome: null } : prev,
  );
  if (!membershipId) return;
  addPendingDismissal(membershipId);
  void sendDismissal(deck.id, membershipId);
}

/** D483/D484: the first-run sheet for an invited member: where you are, who asked you, what you can do. */
export function DeckWelcome({
  deck,
  setSearchOpen,
}: {
  deck: DeckDetail;
  setSearchOpen: (open: boolean) => void;
}): ReactElement {
  const titleId = useId();
  const start = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const categories = useQuery(categoriesQuery(deck.slug));
  const inviter = deck.welcome?.inviter ?? null;
  const close = () => dismiss(queryClient, deck);
  const copy = WELCOME_COPY[deck.language];
  const frame = frameOf(deck.language);

  const openCategories = async () => {
    close();
    const to = '/d/$slug/browse' as const;
    const params = { slug: deck.slug };
    const search = { c: ALL_CATEGORIES };
    await navigate({
      to,
      params,
      search,
      state: (prev) => ({ ...prev, ...fromListState(ALL_CATEGORIES) }),
    });
    await navigate({ to, params, search, state: (prev) => withLayer(prev, 'categories') });
  };

  return (
    <Sheet
      labelledBy={titleId}
      onClose={close}
      initialFocus={start}
      lang={deck.language === 'en' ? undefined : frame.lang}
      dir={deck.language === 'en' ? undefined : frame.dir}
    >
      <h2 className="sheet__title" id={titleId}>
        {withName(copy.title, deck.name)}
      </h2>
      {inviter && (
        <p className="sheet__text">
          {withName(copy.invitedBy, inviter.name ?? inviter.username ?? copy.unnamedInviter)}
        </p>
      )}
      <p className="sheet__text">{ROLE_COPY[deck.language].welcome[deck.role]}</p>
      <ButtonRow className="sheet__actions">
        <Button ref={start} icon="check" label={copy.start} onClick={close} />
        <Button
          icon="search"
          label={copy.search}
          variant="ghost"
          onClick={() => {
            close();
            setSearchOpen(true);
          }}
        />
        {(categories.data?.length ?? 0) > 0 && (
          <Button
            icon="browse"
            label={copy.categories}
            variant="ghost"
            onClick={() => void openCategories()}
          />
        )}
      </ButtonRow>
    </Sheet>
  );
}
