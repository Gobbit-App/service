import { describe, expect, it } from 'vitest';
import { EMPTY_COPY, emptyListCopy } from './empty-copy';

describe('emptyListCopy', () => {
  it('has distinct copy for every view', () => {
    const titles = (['all', 'favorites', 'archived', 'deleted'] as const).map(
      (kind) => emptyListCopy({ kind }, 'en').title,
    );
    titles.push(emptyListCopy({ kind: 'category', slug: 'food' }, 'en').title);
    expect(new Set(titles).size).toBe(5);
  });
});

describe('EMPTY_COPY', () => {
  it('has Hebrew text for every view', () => {
    for (const { title, body } of Object.values(EMPTY_COPY.he)) {
      expect(title).toMatch(/[֐-׿]/);
      expect(body).toMatch(/[֐-׿]/);
    }
  });
});
