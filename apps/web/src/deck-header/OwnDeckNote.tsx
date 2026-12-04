import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, type ReactElement, type RefObject } from 'react';
import type { DeckDetail } from '@gobbit/shared';
import { frameOf } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { clearOwnDeckNote, markOwnDeckNoteDone } from '../api/own-deck-note';
import { Button } from '../ui/buttons/Button';
import { IconButton } from '../ui/buttons/IconButton';
import { OWN_DECK_NOTE_COPY } from './own-deck-note-copy';
import {
  clearOwnDeckNoteDone,
  readOwnDeckNoteDone,
  writeOwnDeckNoteDone,
  type OwnDeckNoteAction,
} from './own-deck-note-store';

const FOCUSABLE =
  'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

/** D538: one PUT of the pending entry; it stays on 401 or a network error and is retried when back online. */
async function sendPending(userId: string): Promise<void> {
  const action = readOwnDeckNoteDone(userId);
  if (!action) return;
  try {
    await markOwnDeckNoteDone(action);
    clearOwnDeckNoteDone();
  } catch (error) {
    if (isApiError(error) && error.status === 400) clearOwnDeckNoteDone();
    else window.addEventListener('online', () => void sendPending(userId), { once: true });
  }
}

/** Re-sends this user's pending entry on mount (a reload or sign-in after a failed send). */
export function useOwnDeckNoteRetry(userId: string): void {
  useEffect(() => {
    void sendPending(userId);
  }, [userId]);
}

export function OwnDeckNote({
  deck,
  userId,
  contentRef,
}: {
  deck: DeckDetail;
  userId: string;
  contentRef: RefObject<HTMLElement | null>;
}): ReactElement {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const copy = OWN_DECK_NOTE_COPY[deck.language];
  const { lang, dir } = frameOf(deck.language);

  const finish = (action: OwnDeckNoteAction) => {
    clearOwnDeckNote(queryClient);
    writeOwnDeckNoteDone(userId, action);
    void sendPending(userId);
  };

  return (
    <section className="own-deck-note" aria-label={copy.label} lang={lang} dir={dir}>
      <span className="own-deck-note__text">{copy.message}</span>
      <Button
        icon="forward"
        label={copy.open}
        onClick={() => {
          finish('opened');
          void navigate({ to: '/d/$slug', params: { slug: 'me' } });
        }}
      />
      <IconButton
        icon="close"
        label={copy.close}
        onClick={() => {
          finish('dismissed');
          contentRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
        }}
      />
    </section>
  );
}
