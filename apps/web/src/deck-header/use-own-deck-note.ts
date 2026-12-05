import { useEffect, useRef, useState } from 'react';
import { defaultStore, type KeyValueStore } from '../lib/last-deck';
import { ownDeckNoteDue } from './own-deck-note-gate';
import {
  clearOwnDeckNoteDone,
  readOwnDeckNoteDone,
  type OwnDeckNoteAction,
} from './own-deck-note-store';

export interface UseOwnDeckNoteInput {
  slug: string;
  userId: string;
  ownDeckNote: { welcomeClosedAt: string } | null | undefined;
  isFetchedAfterMount: boolean;
  online: boolean;
  today: Date;
  consentPending: boolean;
  hasWelcome: boolean;
  welcomeDismissalPending: boolean;
  inBrowse: boolean;
  hintDue: boolean;
  store?: KeyValueStore | null;
  sendDone: (action: OwnDeckNoteAction) => Promise<boolean>;
}

/** The per-visit latch of D537: decided once per slug, then it can only turn off. */
export function useOwnDeckNote(input: UseOwnDeckNoteInput): { show: boolean } {
  const { slug, userId, ownDeckNote, inBrowse, hintDue } = input;
  const store = input.store === undefined ? defaultStore() : input.store;
  const [decision, setDecision] = useState<{ slug: string; show: boolean } | null>(null);

  const usable = ownDeckNote !== undefined && (input.isFetchedAfterMount || !input.online);
  let current = decision?.slug === slug ? decision : null;
  if (!current && usable) {
    current = {
      slug,
      show: ownDeckNoteDue({
        ownDeckNote,
        today: input.today,
        consentPending: input.consentPending,
        hasWelcome: input.hasWelcome,
        welcomeDismissalPending: input.welcomeDismissalPending,
        donePendingForUser: readOwnDeckNoteDone(userId, store) !== null,
        startsInBrowse: inBrowse,
        hintDue,
      }),
    };
    setDecision(current);
  } else if (current?.show && (ownDeckNote === null || (inBrowse && hintDue))) {
    current = { slug, show: false };
    setDecision(current);
  }

  const latest = useRef({ store, sendDone: input.sendDone });
  useEffect(() => {
    latest.current = { store, sendDone: input.sendDone };
  });
  useEffect(() => {
    const resend = () => {
      const { store: s, sendDone } = latest.current;
      const action = readOwnDeckNoteDone(userId, s);
      if (!action) return;
      sendDone(action).then(
        (ok) => {
          if (ok) clearOwnDeckNoteDone(s);
        },
        () => {},
      );
    };
    resend();
    window.addEventListener('online', resend);
    return () => window.removeEventListener('online', resend);
  }, [userId]);

  return { show: current?.show ?? false };
}
