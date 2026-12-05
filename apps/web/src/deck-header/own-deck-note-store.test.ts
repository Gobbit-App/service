// API under test (own-deck-note-store.ts, T020), mirroring welcome-store:
//   OWN_DECK_NOTE_DONE_KEY = 'gobbit:own-deck-note-done:v1'
//   readOwnDeckNoteDone(userId, store = defaultStore()): 'opened' | 'dismissed' | null  (null: absent, corrupt, other user)
//   writeOwnDeckNoteDone(userId, action, store = defaultStore()): void
//   clearOwnDeckNoteDone(store = defaultStore()): void
import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '../lib/last-deck';
import {
  OWN_DECK_NOTE_DONE_KEY,
  clearOwnDeckNoteDone,
  readOwnDeckNoteDone,
  writeOwnDeckNoteDone,
} from './own-deck-note-store';

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('own deck note store', () => {
  it('uses the versioned key', () => {
    expect(OWN_DECK_NOTE_DONE_KEY).toBe('gobbit:own-deck-note-done:v1');
  });

  it('writes and reads { userId, action } for the same user', () => {
    const store = memoryStore();
    expect(readOwnDeckNoteDone('u1', store)).toBeNull();
    writeOwnDeckNoteDone('u1', 'opened', store);
    expect(JSON.parse(store.getItem(OWN_DECK_NOTE_DONE_KEY) ?? 'null')).toEqual({
      userId: 'u1',
      action: 'opened',
    });
    expect(readOwnDeckNoteDone('u1', store)).toBe('opened');
    writeOwnDeckNoteDone('u1', 'dismissed', store);
    expect(readOwnDeckNoteDone('u1', store)).toBe('dismissed');
  });

  it('is not pending for another user', () => {
    const store = memoryStore();
    writeOwnDeckNoteDone('u1', 'dismissed', store);
    expect(readOwnDeckNoteDone('u2', store)).toBeNull();
  });

  it('reads a corrupt value as empty', () => {
    const store = memoryStore();
    for (const bad of [
      '{not json',
      '"u1"',
      '[]',
      'null',
      '{"userId":"u1"}',
      '{"userId":"u1","action":"x"}',
      '{"userId":1,"action":"opened"}',
    ]) {
      store.setItem(OWN_DECK_NOTE_DONE_KEY, bad);
      expect(readOwnDeckNoteDone('u1', store)).toBeNull();
    }
  });

  it('clear removes the entry', () => {
    const store = memoryStore();
    writeOwnDeckNoteDone('u1', 'opened', store);
    clearOwnDeckNoteDone(store);
    expect(store.getItem(OWN_DECK_NOTE_DONE_KEY)).toBeNull();
    expect(readOwnDeckNoteDone('u1', store)).toBeNull();
  });

  it('is empty and silent without storage', () => {
    expect(readOwnDeckNoteDone('u1', null)).toBeNull();
    expect(() => writeOwnDeckNoteDone('u1', 'opened', null)).not.toThrow();
    expect(() => clearOwnDeckNoteDone(null)).not.toThrow();
  });
});
