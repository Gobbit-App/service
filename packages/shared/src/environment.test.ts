import { describe, expect, it } from 'vitest';
import { stagingSuffix } from './environment';

describe('stagingSuffix', () => {
  it('marks only the staging host', () => {
    expect(stagingSuffix('gobbit.niranhome.win')).toBe(' (staging)');
    for (const host of ['thegobbit.app', 'localhost', 'deck.example.org']) {
      expect(stagingSuffix(host)).toBe('');
    }
  });
});
