import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_BANNER,
  ANALYTICS_BANNER_COPY,
  ANALYTICS_PROMPT,
  ANALYTICS_PROMPT_COPY,
} from './privacy';

describe('analytics copy', () => {
  it('keeps English as the existing constants', () => {
    expect(ANALYTICS_BANNER_COPY.en).toBe(ANALYTICS_BANNER);
    expect(ANALYTICS_PROMPT_COPY.en).toMatchObject(ANALYTICS_PROMPT);
  });

  it('has Hebrew for every string', () => {
    for (const copy of [ANALYTICS_BANNER_COPY.he, ANALYTICS_PROMPT_COPY.he]) {
      for (const v of Object.values(copy)) expect(v).toMatch(/[א-ת]/);
    }
  });
});
