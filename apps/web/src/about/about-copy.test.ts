import { describe, expect, it } from 'vitest';
import { ABOUT_COPY } from './about-copy';

describe('ABOUT_COPY', () => {
  it('has Hebrew text for every entry', () => {
    const { purposes, ...rest } = ABOUT_COPY.he;
    for (const text of [...Object.values(rest), ...Object.values(purposes)]) {
      expect(text).toMatch(/[א-ת]/);
    }
  });
});
