import { describe, expect, it } from 'vitest';
import { surveyPublicPayload } from './public-payload';

describe('surveyPublicPayload', () => {
  it('keeps the allow-list and drops visibility flags', () => {
    const stored = {
      answers: ['a', 'b'],
      multi: true,
      allowOther: false,
      deadline: '2026-12-31T00:00:00Z',
      resultsOpen: true,
      showToVisitors: true,
    };
    expect(surveyPublicPayload(stored)).toEqual({
      answers: ['a', 'b'],
      multi: true,
      allowOther: false,
      deadline: '2026-12-31T00:00:00Z',
    });
  });

  it('keeps noDeadline and omits absent fields', () => {
    expect(
      surveyPublicPayload({ answers: ['a'], multi: false, allowOther: true, noDeadline: true }),
    ).toEqual({ answers: ['a'], multi: false, allowOther: true, noDeadline: true });
  });
});
