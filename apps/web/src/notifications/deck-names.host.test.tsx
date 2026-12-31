import { afterEach, describe, expect, it } from 'vitest';
import type { PendingItem } from '@gobbit/shared/reminders';
import { setDeckHost } from '../app/host';
import { pendingEntryMeta } from './pending-entry';

const entry = {
  deck: { name: 'Family' },
  deadline: '2030-01-02T10:00:00.000Z',
  revealAt: '2030-01-01T10:00:00.000Z',
  overdue: false,
} as PendingItem;

describe('rows on a deck host', () => {
  afterEach(() => setDeckHost(null));

  it('does not name the deck', () => {
    expect(pendingEntryMeta(entry, 'waiting').text).toContain('Family · ');
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://main.example',
    });
    for (const section of ['waiting', 'upcoming'] as const) {
      expect(pendingEntryMeta(entry, section).text).not.toMatch(/Family|·\s*$|^\s*·/);
    }
  });
});
