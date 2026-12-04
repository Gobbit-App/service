import {
  SURVEY_ANSWERS_MAX,
  SURVEY_ANSWERS_MIN,
  SURVEY_ANSWER_MAX,
  SURVEY_DEADLINE_MAX_DAYS,
} from '@gobbit/shared/survey-constants';
import { codePointLength, type SurveyExtractFallbackReason } from '@gobbit/shared';
import type { ProposeCardInput } from './extract-prompt';

const DAY_MS = 86_400_000;

/** D529: what the validator knows about surveys for this share. */
export interface SurveyContext {
  /** Public communal deck with a publisher sharing (D529); else a survey becomes text. */
  allowed: boolean;
  personalDeck: boolean;
  now: Date;
}

/** D529: logged as `ingest.survey_extract`. */
export type SurveyDecision =
  | { outcome: 'survey_proposed'; deadline: 'kept' | 'dropped' | 'none' }
  | { outcome: 'survey_fallback'; reason: SurveyExtractFallbackReason };

export type ProposedSurvey =
  | {
      ok: true;
      question: string;
      payload: Record<string, unknown>;
      decision: SurveyDecision & { outcome: 'survey_proposed' };
    }
  | { ok: false; decision: SurveyDecision & { outcome: 'survey_fallback' } };

const fallback = (reason: SurveyExtractFallbackReason): ProposedSurvey => ({
  ok: false,
  decision: { outcome: 'survey_fallback', reason },
});

/** D529: the source's own wording; a bad deadline is dropped, never moved. */
export function proposeSurvey(input: ProposeCardInput, ctx: SurveyContext): ProposedSurvey {
  if (ctx.personalDeck) return fallback('personal_deck');
  if (!ctx.allowed) return fallback('not_allowed');
  const survey = input.survey;
  const answers = (survey?.answers ?? []).map((a) => a.trim());
  if (answers.length < SURVEY_ANSWERS_MIN || answers.length > SURVEY_ANSWERS_MAX) {
    return fallback('answers_count');
  }
  const distinct = new Set(answers.map((a) => a.toLowerCase()));
  if (
    distinct.size !== answers.length ||
    answers.some((a) => a === '' || codePointLength(a) > SURVEY_ANSWER_MAX)
  ) {
    return fallback('answers_invalid');
  }
  const question = survey?.question?.trim() || input.title.trim();
  if (!question) return fallback('answers_invalid');

  const stated = survey?.deadline?.trim();
  const at = stated ? Date.parse(stated) : NaN;
  const valid =
    Number.isFinite(at) &&
    at > ctx.now.getTime() &&
    at <= ctx.now.getTime() + SURVEY_DEADLINE_MAX_DAYS * DAY_MS;
  return {
    ok: true,
    question,
    payload: {
      answers,
      multi: survey?.multi === true,
      deadline: valid ? new Date(at).toISOString() : null,
    },
    decision: {
      outcome: 'survey_proposed',
      deadline: valid ? 'kept' : stated ? 'dropped' : 'none',
    },
  };
}
