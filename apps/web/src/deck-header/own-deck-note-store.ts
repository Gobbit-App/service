import { defaultStore, type KeyValueStore } from '../lib/last-deck';

export const OWN_DECK_NOTE_DONE_KEY = 'gobbit:own-deck-note-done:v1';

export type OwnDeckNoteAction = 'opened' | 'dismissed';

/** What this device last did with the own-deck note for this user; unreadable storage reads as null. */
export function readOwnDeckNoteDone(
  userId: string,
  store: KeyValueStore | null = defaultStore(),
): OwnDeckNoteAction | null {
  if (store === null) return null;
  try {
    const v: unknown = JSON.parse(store.getItem(OWN_DECK_NOTE_DONE_KEY) ?? 'null');
    if (typeof v !== 'object' || v === null) return null;
    const { userId: id, action } = v as Record<string, unknown>;
    return id === userId && (action === 'opened' || action === 'dismissed') ? action : null;
  } catch {
    return null;
  }
}

export function writeOwnDeckNoteDone(
  userId: string,
  action: OwnDeckNoteAction,
  store: KeyValueStore | null = defaultStore(),
): void {
  if (store === null) return;
  try {
    store.setItem(OWN_DECK_NOTE_DONE_KEY, JSON.stringify({ userId, action }));
  } catch {
    // Private mode or quota: the note may show again, which is acceptable.
  }
}

export function clearOwnDeckNoteDone(store: KeyValueStore | null = defaultStore()): void {
  if (store === null) return;
  try {
    store.removeItem(OWN_DECK_NOTE_DONE_KEY);
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}
