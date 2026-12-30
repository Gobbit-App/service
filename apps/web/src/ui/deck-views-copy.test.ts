import { describe, expect, it } from 'vitest';
import { VIEW_LABELS } from './deck-views-copy';

describe('VIEW_LABELS', () => {
  it('names every fixed view in Hebrew', () => {
    for (const label of Object.values(VIEW_LABELS.he)) expect(label).toMatch(/[א-ת]/);
  });
});
