import { codePointLength } from '@gobbit/shared/card-limits';
import {
  SURVEY_ANSWERS_MAX,
  SURVEY_ANSWERS_MIN,
  SURVEY_ANSWER_MAX,
  SURVEY_DEADLINE_MAX_DAYS,
} from '@gobbit/shared/survey-constants';
import { isoToLocalInput, localInputToIso } from './reminder-draft';
import type { FieldErrors } from './validate';

/** 056: a survey payload while editing; `deadline` is a `datetime-local` value ('' = none). */
export type SurveyDraftPayload = {
  answers: string[];
  multi: boolean;
  allowOther: boolean;
  deadline: string;
  noDeadline: boolean;
  resultsOpen: boolean;
  anonymous: boolean;
  showToVisitors: boolean;
};

export const ANSWERS_MIN = `Add at least ${SURVEY_ANSWERS_MIN} answers`;
export const ANSWERS_MAX = `At most ${SURVEY_ANSWERS_MAX} answers`;
export const ANSWER_REQUIRED = 'Answer is required';
export const ANSWER_TOO_LONG = `Answer must be at most ${SURVEY_ANSWER_MAX} characters`;
export const ANSWER_DUPLICATE = 'Answers must be different';
export const SURVEY_DEADLINE_REQUIRED = 'Pick a deadline or choose no deadline';
export const SURVEY_DEADLINE_IN_PAST = 'The deadline must be in the future';
export const SURVEY_DEADLINE_TOO_FAR = `The deadline can be at most ${SURVEY_DEADLINE_MAX_DAYS} days ahead`;
export const SURVEY_TITLE_REQUIRED = 'Ask a question';

export function newSurveyPayload(): SurveyDraftPayload {
  return {
    answers: ['', ''],
    multi: false,
    allowOther: false,
    deadline: '',
    noDeadline: false,
    resultsOpen: false,
    anonymous: true,
    showToVisitors: false,
  };
}

/** A new survey starts with sample answers that teach the format. */
export function sampleSurvey(): SurveyDraftPayload {
  return { ...newSurveyPayload(), answers: ['Yes', 'No'] };
}

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

export function surveyDraftFromPayload(raw: Record<string, unknown>): SurveyDraftPayload {
  const base = newSurveyPayload();
  return {
    answers: Array.isArray(raw['answers'])
      ? raw['answers'].filter((a): a is string => typeof a === 'string')
      : base.answers,
    multi: bool(raw['multi'], base.multi),
    allowOther: bool(raw['allowOther'], base.allowOther),
    deadline: typeof raw['deadline'] === 'string' ? isoToLocalInput(raw['deadline']) : '',
    noDeadline: bool(raw['noDeadline'], base.noDeadline),
    resultsOpen: bool(raw['resultsOpen'], base.resultsOpen),
    anonymous: bool(raw['anonymous'], base.anonymous),
    showToVisitors: bool(raw['showToVisitors'], base.showToVisitors),
  };
}

export function surveyToPayload(p: SurveyDraftPayload): Record<string, unknown> {
  const deadline = p.noDeadline ? null : localInputToIso(p.deadline);
  return {
    answers: p.answers.map((a) => a.trim()),
    multi: p.multi,
    allowOther: p.allowOther,
    deadline,
    noDeadline: p.noDeadline,
    // no deadline means results are open from the start
    resultsOpen: p.noDeadline || p.resultsOpen,
    anonymous: p.anonymous,
    showToVisitors: p.showToVisitors,
  };
}

/** Client mirror of `surveyPayloadSchema`; the server stays authoritative (locks included). */
export function checkSurvey(
  p: SurveyDraftPayload,
  errors: FieldErrors,
  title: string,
  now: Date = new Date(),
): void {
  if (title.trim() === '') errors['title'] = SURVEY_TITLE_REQUIRED;
  if (p.answers.length < SURVEY_ANSWERS_MIN) errors['payload.answers'] = ANSWERS_MIN;
  if (p.answers.length > SURVEY_ANSWERS_MAX) errors['payload.answers'] = ANSWERS_MAX;
  const seen = new Set<string>();
  p.answers.forEach((raw, i) => {
    const a = raw.trim();
    const path = `payload.answers.${i}`;
    if (a === '') errors[path] = ANSWER_REQUIRED;
    else if (codePointLength(a) > SURVEY_ANSWER_MAX) errors[path] = ANSWER_TOO_LONG;
    else if (seen.has(a.toLowerCase())) errors[path] = ANSWER_DUPLICATE;
    seen.add(a.toLowerCase());
  });
  if (p.noDeadline) return;
  const iso = localInputToIso(p.deadline);
  if (iso === null) errors['payload.deadline'] = SURVEY_DEADLINE_REQUIRED;
  else {
    const ms = new Date(iso).getTime() - now.getTime();
    if (ms <= 0) errors['payload.deadline'] = SURVEY_DEADLINE_IN_PAST;
    else if (ms > SURVEY_DEADLINE_MAX_DAYS * 86_400_000) {
      errors['payload.deadline'] = SURVEY_DEADLINE_TOO_FAR;
    }
  }
}
