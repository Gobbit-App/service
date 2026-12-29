import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-error';
import { SURVEY_COPY } from './survey-copy';
import { surveyResponseErrorMessage } from './use-survey-response';

const HEBREW = /[\u0590-\u05FF]/;
const { he } = SURVEY_COPY;

describe('survey copy', () => {
  it('words every Hebrew entry', () => {
    // the name and line joiners add no words of their own
    const worded = Object.entries(he).filter(([key]) => key !== 'name' && key !== 'line');
    const lines = worded.flatMap(([, entry]) =>
      typeof entry === 'string'
        ? [entry]
        : [1, 2, 5].map((n) => (entry as (a: unknown) => string)(n)),
    );
    for (const line of lines) expect(line).toMatch(HEBREW);
    expect(he.answered(1)).toBe('אדם אחד ענה');
    expect(he.line(he.name('ann'), 'Red')).toBe('\u2068\u2068ann\u2069\u2069: \u2068Red\u2069');
  });

  it('never shows the server detail in Hebrew', () => {
    const err = new ApiError(400, { type: '/problems/unknown', detail: 'English detail' } as never);
    expect(surveyResponseErrorMessage(err, 'he')).toBe(he.sendFailed);
    expect(surveyResponseErrorMessage(err, 'en')).toBe('English detail');
  });
});
