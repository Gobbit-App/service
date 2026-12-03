import type { Db } from '@gobbit/db';
import type { Item } from '@gobbit/shared';
import { codePointLength } from '@gobbit/shared';
import {
  surveyPayloadSchema,
  surveyResponseBodySchema,
  type SurveyPayload,
  type SurveyResultsDetail,
  type SurveyResponseBody,
} from '@gobbit/shared/surveys';
import { SURVEY_ANSWERS_MIN } from '@gobbit/shared/survey-constants';
import { HttpError, conflict, unprocessableField, unprocessable } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { createSurveysRepo } from '../repositories/surveys.repo';
import type { Actor } from '../types';
import type { SurveyDecisions, SurveyResponseRefusal, SurveyWriteReason } from './surveys.events';

export const SURVEY_LOCKED_PROBLEM = '/problems/survey-locked';

const DAY_MS = 86_400_000;

/** D521/D529: env-tunable limits (may only lower the shared caps). */
export interface SurveyLimits {
  answersMax: number;
  answerMax: number;
  deadlineMaxDays: number;
}

/** An HttpError that says why, so the caller can log `survey.write` with the request's context. */
export class SurveyRefusal extends HttpError {
  constructor(
    readonly reason: SurveyWriteReason,
    base: HttpError,
  ) {
    super(base.status, base.type, base.title, base.detail, base.errors);
  }
}

const refuse = (reason: SurveyWriteReason, e: HttpError) => new SurveyRefusal(reason, e);
const time = (iso: string | null) => (iso === null ? null : new Date(iso).getTime());

/** D529: a proposed survey is published only with a deadline still ahead (or No deadline). */
export function assertPublishable(item: { type: string; payload: unknown }, now: Date): void {
  if (item.type !== 'survey') return;
  const p = surveyPayloadSchema.parse(item.payload);
  if (p.deadline === null) {
    if (p.noDeadline) return;
    throw refuse(
      'deadline_required',
      unprocessable('Set a deadline or choose No deadline', '/problems/survey-deadline-required'),
    );
  }
  if (time(p.deadline)! <= now.getTime()) {
    throw refuse(
      'deadline_past',
      unprocessable('The deadline has passed', '/problems/survey-deadline-past'),
    );
  }
}

export const surveyMergeRefusal = () =>
  refuse('merge', conflict("A survey can't be merged with another card", '/problems/survey-merge'));

/**
 * D521: checks a survey write (`before` absent on create) and returns the payload to store. The
 * deadline is checked only when set or changed; once `hasResponses` the locked fields can't move.
 * Throws `SurveyRefusal` (carrying the `survey.write` reason) for the rules it owns.
 */
export function checkPayload(
  input: { title: string | null | undefined; payload: unknown; status?: string },
  opts: { before?: SurveyPayload | null; limits: SurveyLimits; now: Date; hasResponses: boolean },
): SurveyPayload {
  const { before = null, limits, now, hasResponses } = opts;
  if (!input.title?.trim()) throw unprocessableField('title', 'A survey needs a question');

  const p = surveyPayloadSchema.parse(input.payload);
  if (p.answers.length < SURVEY_ANSWERS_MIN || p.answers.length > limits.answersMax) {
    throw unprocessableField(
      'payload.answers',
      `Between ${SURVEY_ANSWERS_MIN} and ${limits.answersMax} answers`,
    );
  }
  if (p.answers.some((a) => codePointLength(a) > limits.answerMax)) {
    throw unprocessableField(
      'payload.answers',
      `An answer is at most ${limits.answerMax} characters`,
    );
  }

  const changed = !before || time(before.deadline) !== time(p.deadline);

  if (hasResponses && before) {
    const lock = (field: string) =>
      refuse(
        'locked_field',
        conflict(`${field} can't change once people have answered`, SURVEY_LOCKED_PROBLEM),
      );
    for (const f of ['answers', 'multi', 'allowOther', 'anonymous', 'noDeadline'] as const) {
      if (JSON.stringify(p[f]) !== JSON.stringify(before[f])) throw lock(f);
    }
    if (before.resultsOpen && !p.resultsOpen) throw lock('resultsOpen');
    if (changed) {
      const was = time(before.deadline);
      if (was === null || was <= now.getTime() || (time(p.deadline) ?? 0) < was)
        throw lock('deadline');
    }
  }

  if (p.deadline !== null && changed) {
    const at = time(p.deadline)!;
    if (at <= now.getTime()) {
      throw refuse(
        'deadline_past',
        unprocessableField('payload.deadline', 'The deadline must be in the future'),
      );
    }
    if (at > now.getTime() + limits.deadlineMaxDays * DAY_MS) {
      throw refuse(
        'deadline_too_far',
        unprocessableField(
          'payload.deadline',
          `The deadline can be at most ${limits.deadlineMaxDays} days ahead`,
        ),
      );
    }
  }
  if (input.status === 'published' && p.deadline === null && !p.noDeadline) {
    throw refuse(
      'deadline_required',
      unprocessableField('payload.deadline', 'Set a deadline or choose No deadline'),
    );
  }
  return p;
}

const problem = (slug: string) => `/problems/survey-${slug}`;
const invalid = (field: 'choices' | 'other', message: string) =>
  new HttpError(422, problem('invalid-response'), 'Unprocessable Content', message, [
    { path: field, message },
  ]);

/** D524: a reader's answer. Access and the returned Item come from `getItem` (item.read + visibility, 404). */
export function createSurveysService(deps: {
  db: Db;
  repo: Pick<
    ReturnType<typeof createSurveysRepo>,
    'lockItem' | 'insertResponse' | 'usernameOf' | 'resultsDetail'
  >;
  getItem: (actor: Actor, itemId: string) => Promise<Item>;
  decisions: DecisionLogger<SurveyDecisions>;
  purgeDeck?: (deckId: string) => void;
}) {
  const { db, repo, getItem, decisions, purgeDeck = () => {} } = deps;

  return {
    /** D523: Other texts and, for a named survey, who picked what; item.read + visibility come from `getItem`. */
    async resultsDetail(actor: Actor, itemId: string): Promise<SurveyResultsDetail> {
      const item = await getItem(actor, itemId);
      if (!item.survey?.resultsVisible) {
        throw new HttpError(
          403,
          problem('results-hidden'),
          'Forbidden',
          'Results are not visible yet',
        );
      }
      const rows = await repo.resultsDetail(itemId);
      const p = surveyPayloadSchema.parse(item.payload);
      const otherTexts = rows.flatMap((r) => (r.other === null ? [] : [r.other]));
      if (p.anonymous) return { otherTexts, named: null };
      return {
        otherTexts,
        named: {
          byAnswer: p.answers.map((_, i) =>
            rows.filter((r) => r.choices.includes(i)).map((r) => r.username),
          ),
          other: rows.flatMap((r) =>
            r.other === null ? [] : [{ username: r.username, text: r.other }],
          ),
        },
      };
    },

    async respond(actor: Actor, itemId: string, body: SurveyResponseBody): Promise<Item> {
      const found = await getItem(actor, itemId);
      const log = (reason?: SurveyResponseRefusal) =>
        decisions.record('survey.response', {
          ...(reason ? { outcome: 'refused', reason } : { outcome: 'accepted' }),
          requestId: actor.requestId ?? 'internal',
          actorId: actor.user.id,
          itemId,
          deckId: found.deckId,
        } as never);
      const refuse = (reason: SurveyResponseRefusal, e: HttpError) => {
        log(reason);
        return e;
      };

      const parsed = surveyResponseBodySchema.safeParse(body);
      if (!parsed.success) {
        throw refuse('invalid', invalid('choices', 'Pick an answer'));
      }

      let showToVisitors = false;
      await db.transaction(async (tx) => {
        const row = await repo.lockItem(tx, itemId, 'share');
        if (!row || row.deletedAt || row.status !== 'published') {
          throw refuse(
            'not_published',
            conflict('This survey is not open', problem('not-published')),
          );
        }
        const p = surveyPayloadSchema.parse(row.payload);
        if (p.deadline !== null && new Date(p.deadline) <= row.now) {
          throw refuse('closed', conflict('This survey is closed', problem('closed')));
        }

        const choices = [...new Set(parsed.data.choices)].sort((a, b) => a - b);
        const other = parsed.data.other?.trim() || undefined;
        const bad = (field: 'choices' | 'other', detail: string) =>
          refuse('invalid', invalid(field, detail));
        if (
          choices.length !== parsed.data.choices.length ||
          choices.some((i) => i >= p.answers.length)
        )
          throw bad('choices', 'Pick from the listed answers, once each');
        if (other !== undefined && !p.allowOther) throw bad('other', 'This survey has no Other');
        const picks = choices.length + (other === undefined ? 0 : 1);
        if (picks === 0 || (!p.multi && picks !== 1)) throw bad('choices', 'Pick one answer');

        if (!p.anonymous && !(await repo.usernameOf(tx, actor.user.id))) {
          throw refuse(
            'username_required',
            unprocessable(
              'Choose a username to answer a named survey',
              problem('username-required'),
            ),
          );
        }

        try {
          await repo.insertResponse(tx, {
            itemId,
            userId: actor.user.id,
            choices,
            other: other ?? null,
          });
        } catch (err) {
          if (err instanceof HttpError && err.status === 409) log('already_answered');
          throw err;
        }
        showToVisitors = p.showToVisitors && row.publicSurveys;
      });

      log();
      if (showToVisitors) purgeDeck(found.deckId);
      return getItem(actor, itemId);
    },
  };
}
