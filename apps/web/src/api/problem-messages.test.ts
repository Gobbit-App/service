import { describe, it, expect } from 'vitest';
import { ApiError } from './api-error';
import {
  GENERIC_SAVE_ERROR,
  LIFECYCLE_PROBLEM_COPY,
  PROBLEM_COPY,
  SURVEY_PROBLEM_COPY,
  lifecycleErrorMessage,
  problemMessages,
} from './problem-messages';

describe('lifecycleErrorMessage', () => {
  it.each([
    ['/problems/use-restore', 'Restore'],
    ['/problems/invalid-transition', 'Proposals'],
    ['/problems/undo-expired', '30 days'],
    ['/problems/item-needs-category', 'categories'],
  ])('maps %s to its copy', (type, fragment) => {
    const err = new ApiError(409, { type, title: 'Conflict' });
    expect(lifecycleErrorMessage(err, "Couldn't archive the card.", 'en')).toContain(fragment);
  });

  it('uses role and availability copy for 403 and 404', () => {
    expect(lifecycleErrorMessage(new ApiError(403, { title: 'Forbidden' }), 'x', 'en')).toMatch(
      /permission/,
    );
    expect(lifecycleErrorMessage(new ApiError(404, { title: 'Not found' }), 'x', 'en')).toMatch(
      /no longer available/,
    );
  });

  it('falls back to the detail, then the given line; network errors mention the connection', () => {
    expect(lifecycleErrorMessage(new ApiError(500, { detail: 'Boom' }), 'Failed.', 'en')).toBe(
      'Boom',
    );
    expect(lifecycleErrorMessage(new ApiError(500, null), 'Failed.', 'en')).toBe('Failed.');
    expect(lifecycleErrorMessage(new TypeError('Failed to fetch'), 'Failed.', 'en')).toMatch(
      /connection/,
    );
  });
});

describe('problemMessages', () => {
  it('returns the field messages of a validation problem', () => {
    const err = new ApiError(400, {
      title: 'Validation failed',
      errors: [{ path: 'body', message: 'Body must be at most 2000 characters' }],
    });
    expect(problemMessages(err)).toEqual(['Body must be at most 2000 characters']);
  });

  it('falls back to the detail, then the title', () => {
    expect(problemMessages(new ApiError(409, { title: 'Conflict', detail: 'Taken' }))).toEqual([
      'Taken',
    ]);
    expect(problemMessages(new ApiError(500, { title: 'Server error' }))).toEqual(['Server error']);
  });

  it('ignores malformed field entries and uses the next fallback', () => {
    const err = new ApiError(400, { title: 'Bad', errors: [null, { path: 'x' }, 'nope'] });
    expect(problemMessages(err)).toEqual(['Bad']);
  });

  it.each([
    ['/problems/survey-deadline-required', 'Set a deadline'],
    ['/problems/survey-deadline-past', 'already passed'],
    ['/problems/survey-merge', "can't be merged"],
  ])('gives the survey problem %s its own copy', (type, fragment) => {
    const err = new ApiError(422, { type, title: 'x', detail: 'server words' });
    expect(problemMessages(err)[0]).toContain(fragment);
  });

  it('returns the generic line for network failures and unknown errors', () => {
    expect(problemMessages(new TypeError('Failed to fetch'))).toEqual([GENERIC_SAVE_ERROR]);
    expect(problemMessages(new ApiError(500, null))).toEqual([GENERIC_SAVE_ERROR]);
    expect(problemMessages(undefined)).toEqual([GENERIC_SAVE_ERROR]);
  });
});

// D592: the web words every problem in the frame language; server detail/title never shows in Hebrew.
// Expected API (T010): PROBLEM_COPY: Record<Language, { generic; connection; forbidden; notFound; types: Record<string, string> }>,
// problemMessages(err, language = 'en'), lifecycleErrorMessage(err, fallback, language).
const HEBREW = /[\u0590-\u05FF]/;
const KNOWN_TYPES = [
  ...Object.keys(LIFECYCLE_PROBLEM_COPY),
  ...Object.keys(SURVEY_PROBLEM_COPY),
  '/problems/survey-deadline-required',
  '/problems/survey-deadline-past',
  '/problems/survey-merge',
];

describe('Hebrew problem copy (D592)', () => {
  it('has the same problem types in both languages, each in Hebrew letters', () => {
    expect(Object.keys(PROBLEM_COPY.he.types).sort()).toEqual(
      Object.keys(PROBLEM_COPY.en.types).sort(),
    );
    for (const type of KNOWN_TYPES) expect(PROBLEM_COPY.en.types[type], type).toBeTruthy();
    for (const text of [
      ...Object.values(PROBLEM_COPY.he.types),
      PROBLEM_COPY.he.generic,
      PROBLEM_COPY.he.connection,
      PROBLEM_COPY.he.forbidden,
      PROBLEM_COPY.he.notFound,
    ])
      expect(text).toMatch(HEBREW);
  });

  it.each(KNOWN_TYPES)('words %s in Hebrew, ignoring the server text', (type) => {
    const err = new ApiError(409, { type, title: 'Server title', detail: 'Server detail' });
    expect(problemMessages(err, 'he')).toEqual([PROBLEM_COPY.he.types[type]]);
    expect(lifecycleErrorMessage(err, 'x', 'he')).toBe(PROBLEM_COPY.he.types[type]);
  });

  it('never shows detail, title or field messages in Hebrew', () => {
    const err = new ApiError(400, {
      title: 'Server title',
      detail: 'Server detail',
      errors: [{ message: 'Field words' }],
    });
    expect(problemMessages(err, 'he')).toEqual([PROBLEM_COPY.he.generic]);
    expect(lifecycleErrorMessage(new ApiError(500, { detail: 'Boom' }), 'חלופה', 'he')).toBe(
      'חלופה',
    );
  });

  it('words network failures, 403 and 404 in Hebrew', () => {
    expect(problemMessages(new TypeError('Failed to fetch'), 'he')).toEqual([
      PROBLEM_COPY.he.generic,
    ]);
    expect(lifecycleErrorMessage(new TypeError('x'), 'חלופה', 'he')).toContain(
      PROBLEM_COPY.he.connection,
    );
    expect(lifecycleErrorMessage(new ApiError(403, { detail: 'No' }), 'x', 'he')).toBe(
      PROBLEM_COPY.he.forbidden,
    );
    expect(lifecycleErrorMessage(new ApiError(404, { detail: 'No' }), 'x', 'he')).toBe(
      PROBLEM_COPY.he.notFound,
    );
  });

  it('keeps the English output unchanged when the language is given', () => {
    const err = new ApiError(409, { title: 'Conflict', detail: 'Taken' });
    expect(problemMessages(err, 'en')).toEqual(['Taken']);
    expect(lifecycleErrorMessage(new ApiError(500, { detail: 'Boom' }), 'F.', 'en')).toBe('Boom');
    expect(problemMessages(new ApiError(500, null), 'en')).toEqual([GENERIC_SAVE_ERROR]);
  });
});

describe('a missing second step (072)', () => {
  const refused = (reason: string) =>
    new ApiError(403, { type: '/problems/second-step-required', title: 'T', status: 403, reason });

  it('names the setup for not_set_up only, in both languages', () => {
    expect(problemMessages(refused('not_set_up'))).toEqual([PROBLEM_COPY.en.notSetUp]);
    expect(lifecycleErrorMessage(refused('not_set_up'), 'x', 'he')).toBe(PROBLEM_COPY.he.notSetUp);
    expect(problemMessages(refused('not_fresh'))).toEqual(['T']);
  });
});
