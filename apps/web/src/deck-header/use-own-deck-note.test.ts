// Contract for T023 (use-own-deck-note.ts), the per-visit latch of D537, used by DeckLayout:
//   useOwnDeckNote(input): { show: boolean }
//   input: {
//     slug: string;                       // one decision per slug
//     userId: string;
//     ownDeckNote: { welcomeClosedAt: string } | null | undefined; // deck query data; undefined = no data yet
//     isFetchedAfterMount: boolean;       // the deck query's flag: the answer is fresh from the server
//     online: boolean;                    // offline: the cached answer decides
//     today: Date;
//     consentPending: boolean;
//     hasWelcome: boolean;
//     welcomeDismissalPending: boolean;
//     inBrowse: boolean;                  // current route; the value at the decision is the visit's start
//     hintDue: boolean;                   // "How to browse" still due
//     store?: KeyValueStore | null;       // own-deck-note-store, default defaultStore()
//     sendDone: (action: 'opened' | 'dismissed') => Promise<boolean>; // true = drop the pending entry (204/400), false = keep
//   }
// Rules: decides once per slug on the first usable answer (fresh, or cached while offline) through
// ownDeckNoteDue; afterwards never turns on, turns off on a server null, and turns off for the rest of the
// visit when the person moves into Browse while the hint is due. A pending done for userId is re-sent on
// mount and on window 'online'; the store entry is cleared when sendDone resolves true.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../lib/last-deck';
import { readOwnDeckNoteDone, writeOwnDeckNoteDone } from './own-deck-note-store';
import { useOwnDeckNote } from './use-own-deck-note';

type Props = Parameters<typeof useOwnDeckNote>[0];

const due = { welcomeClosedAt: '2026-12-01T10:00:00.000Z' };

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function props(over: Partial<Props> = {}): Props {
  return {
    slug: 'a',
    userId: 'u1',
    ownDeckNote: due,
    isFetchedAfterMount: true,
    online: true,
    today: new Date('2026-12-04T10:00:00.000Z'),
    consentPending: false,
    hasWelcome: false,
    welcomeDismissalPending: false,
    inBrowse: false,
    hintDue: false,
    store: memoryStore(),
    sendDone: vi.fn(() => Promise.resolve(true)),
    ...over,
  };
}

function setup(over: Partial<Props> = {}) {
  return renderHook((p: Props) => useOwnDeckNote(p), { initialProps: props(over) });
}

describe('useOwnDeckNote (D537)', () => {
  it('a cached null followed by a fresh due answer shows the note', () => {
    const store = memoryStore();
    const h = setup({ ownDeckNote: null, isFetchedAfterMount: false, store });
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ store }));
    expect(h.result.current.show).toBe(true);
  });

  it('does not trust a cached due answer while online and not yet refetched', () => {
    const h = setup({ isFetchedAfterMount: false });
    expect(h.result.current.show).toBe(false);
  });

  it('offline, the cached answer decides', () => {
    const h = setup({ online: false, isFetchedAfterMount: false });
    expect(h.result.current.show).toBe(true);
  });

  it('once the visit started without the note, a later refetch to non-null does not show it', () => {
    const store = memoryStore();
    const h = setup({ ownDeckNote: null, store });
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ store }));
    expect(h.result.current.show).toBe(false);
  });

  it('a refetch to null hides a shown note', () => {
    const store = memoryStore();
    const h = setup({ store });
    expect(h.result.current.show).toBe(true);
    h.rerender(props({ ownDeckNote: null, store }));
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ store }));
    expect(h.result.current.show).toBe(false);
  });

  it('moving to another slug decides again', () => {
    const store = memoryStore();
    const h = setup({ store });
    expect(h.result.current.show).toBe(true);
    h.rerender(props({ slug: 'b', isFetchedAfterMount: false, store }));
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ slug: 'b', store }));
    expect(h.result.current.show).toBe(true);
    h.rerender(props({ slug: 'c', ownDeckNote: null, store }));
    expect(h.result.current.show).toBe(false);
  });

  it('moving from a list into Browse while the hint is due hides it for the rest of the visit', () => {
    const store = memoryStore();
    const h = setup({ hintDue: true, store });
    expect(h.result.current.show).toBe(true);
    h.rerender(props({ hintDue: true, inBrowse: true, store }));
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ hintDue: true, inBrowse: false, store }));
    expect(h.result.current.show).toBe(false);
  });

  it('a visit that starts in Browse with the hint due never shows it', () => {
    const store = memoryStore();
    const h = setup({ hintDue: true, inBrowse: true, store });
    expect(h.result.current.show).toBe(false);
    h.rerender(props({ hintDue: false, inBrowse: false, store }));
    expect(h.result.current.show).toBe(false);
  });

  it('stays hidden while a done is pending for this user', () => {
    const store = memoryStore();
    writeOwnDeckNoteDone('u1', 'dismissed', store);
    const h = setup({ store, sendDone: vi.fn(() => Promise.resolve(false)) });
    expect(h.result.current.show).toBe(false);
  });

  describe('pending done', () => {
    it('is re-sent on mount and on online, and cleared once accepted', async () => {
      const store = memoryStore();
      writeOwnDeckNoteDone('u1', 'opened', store);
      const sendDone = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
      setup({ store, sendDone });
      expect(sendDone).toHaveBeenCalledTimes(1);
      expect(sendDone).toHaveBeenCalledWith('opened');
      await act(async () => {});
      expect(readOwnDeckNoteDone('u1', store)).toBe('opened');

      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      expect(sendDone).toHaveBeenCalledTimes(2);
      expect(readOwnDeckNoteDone('u1', store)).toBeNull();
    });

    it('sends nothing for another user, or when nothing is pending', async () => {
      const store = memoryStore();
      writeOwnDeckNoteDone('u2', 'opened', store);
      const sendDone = vi.fn(() => Promise.resolve(true));
      setup({ store, sendDone });
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      expect(sendDone).not.toHaveBeenCalled();
      expect(readOwnDeckNoteDone('u2', store)).toBe('opened');
    });

    it('stops listening on unmount', async () => {
      const store = memoryStore();
      writeOwnDeckNoteDone('u1', 'opened', store);
      const sendDone = vi.fn(() => Promise.resolve(false));
      const h = setup({ store, sendDone });
      h.unmount();
      sendDone.mockClear();
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      expect(sendDone).not.toHaveBeenCalled();
    });
  });
});
