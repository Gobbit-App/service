import { describe, expect, it } from 'vitest';
import { BROWSE_COPY } from './browse-copy';

describe('BROWSE_COPY', () => {
  it('has a non-empty Hebrew string with a Hebrew letter for every key', () => {
    for (const value of Object.values(BROWSE_COPY.he)) {
      expect(value).toMatch(/[֐-׿]/);
    }
    expect(Object.keys(BROWSE_COPY.he)).toEqual(Object.keys(BROWSE_COPY.en));
  });
});
