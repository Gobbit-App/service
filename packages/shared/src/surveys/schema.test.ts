import { describe, expect, it } from 'vitest';
import { surveyPayloadSchema } from './schema';

const ok = (o: object = {}) => surveyPayloadSchema.safeParse({ answers: ['a', 'b'], ...o });

describe('surveyPayloadSchema', () => {
  it('applies defaults', () => {
    expect(ok().data).toEqual({
      answers: ['a', 'b'],
      multi: false,
      allowOther: false,
      deadline: null,
      noDeadline: false,
      resultsOpen: false,
      anonymous: true,
      showToVisitors: false,
    });
  });

  it('enforces 2 to 10 answers', () => {
    expect(ok({ answers: ['a'] }).success).toBe(false);
    expect(ok({ answers: Array.from({ length: 11 }, (_, i) => 'x' + i) }).success).toBe(false);
    expect(ok({ answers: Array.from({ length: 10 }, (_, i) => 'x' + i) }).success).toBe(true);
  });

  it('counts code points and trims', () => {
    expect(ok({ answers: ['😀'.repeat(100), 'b'] }).success).toBe(true);
    expect(ok({ answers: ['😀'.repeat(101), 'b'] }).success).toBe(false);
    expect(ok({ answers: ['  ', 'b'] }).success).toBe(false);
  });

  it('refuses duplicates ignoring case', () => {
    expect(ok({ answers: ['Yes', ' yes '] }).success).toBe(false);
  });

  it('refuses no deadline with closed results or a date', () => {
    expect(ok({ noDeadline: true }).success).toBe(false);
    expect(ok({ noDeadline: true, resultsOpen: true }).success).toBe(true);
    expect(
      ok({ noDeadline: true, resultsOpen: true, deadline: '2030-01-01T00:00:00Z' }).success,
    ).toBe(false);
  });
});
