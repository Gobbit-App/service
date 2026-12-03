import { describe, expect, it } from 'vitest';
import {
  ANSWER_DUPLICATE,
  ANSWER_REQUIRED,
  ANSWER_TOO_LONG,
  ANSWERS_MAX,
  ANSWERS_MIN,
  checkSurvey,
  newSurveyPayload,
  SURVEY_DEADLINE_IN_PAST,
  SURVEY_DEADLINE_REQUIRED,
  SURVEY_DEADLINE_TOO_FAR,
  SURVEY_TITLE_REQUIRED,
  surveyDraftFromPayload,
  surveyToPayload,
  type SurveyDraftPayload,
} from './survey-draft';
import type { FieldErrors } from './validate';

const NOW = new Date(2026, 10, 3, 14, 30);

const check = (p: Partial<SurveyDraftPayload>, title = 'Pizza?'): FieldErrors => {
  const errors: FieldErrors = {};
  checkSurvey(
    { ...newSurveyPayload(), answers: ['Yes', 'No'], deadline: '2026-11-10T09:00', ...p },
    errors,
    title,
    NOW,
  );
  return errors;
};

describe('survey draft (056)', () => {
  it('round-trips a payload through the draft', () => {
    const draft = {
      ...newSurveyPayload(),
      answers: ['Yes', 'No'],
      deadline: '2026-11-10T09:00',
      multi: true,
    };
    const payload = surveyToPayload(draft);
    expect(payload['answers']).toEqual(['Yes', 'No']);
    expect(surveyDraftFromPayload(payload)).toEqual(draft);
  });

  it('trims answers on save', () => {
    expect(
      surveyToPayload({ ...newSurveyPayload(), answers: [' a ', 'b'], noDeadline: true })[
        'answers'
      ],
    ).toEqual(['a', 'b']);
  });

  it('noDeadline clears the deadline and forces open results', () => {
    const p = surveyToPayload({
      ...newSurveyPayload(),
      answers: ['a', 'b'],
      deadline: '2026-11-10T09:00',
      noDeadline: true,
    });
    expect(p['deadline']).toBeNull();
    expect(p['resultsOpen']).toBe(true);
  });

  it('a valid survey has no errors', () => {
    expect(check({})).toEqual({});
    expect(check({ deadline: '', noDeadline: true })).toEqual({});
  });

  it('requires a question', () => {
    expect(check({}, ' ')['title']).toBe(SURVEY_TITLE_REQUIRED);
  });

  it('keys answer errors by index', () => {
    expect(check({ answers: ['Yes'] })['payload.answers']).toBe(ANSWERS_MIN);
    expect(
      check({ answers: Array.from({ length: 21 }, (_, i) => String(i)) })['payload.answers'],
    ).toBe(ANSWERS_MAX);
    const e = check({ answers: ['Yes', ' ', 'yes', 'x'.repeat(200)] });
    expect(e['payload.answers.1']).toBe(ANSWER_REQUIRED);
    expect(e['payload.answers.2']).toBe(ANSWER_DUPLICATE);
    expect(e['payload.answers.3']).toBe(ANSWER_TOO_LONG);
    expect(e['payload.answers.0']).toBeUndefined();
  });

  it('checks the deadline', () => {
    expect(check({ deadline: '' })['payload.deadline']).toBe(SURVEY_DEADLINE_REQUIRED);
    expect(check({ deadline: '2026-11-01T09:00' })['payload.deadline']).toBe(
      SURVEY_DEADLINE_IN_PAST,
    );
    expect(check({ deadline: '2028-06-01T09:00' })['payload.deadline']).toBe(
      SURVEY_DEADLINE_TOO_FAR,
    );
  });
});
