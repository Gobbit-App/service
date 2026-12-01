import { z } from 'zod';
import { codePointLength } from '../utils/utf8-bytes';
import {
  SURVEY_ANSWERS_MAX,
  SURVEY_ANSWERS_MIN,
  SURVEY_ANSWER_MAX,
  SURVEY_OTHER_MAX,
} from './constants';

const answerSchema = z
  .string()
  .trim()
  .refine((s) => codePointLength(s) >= 1 && codePointLength(s) <= SURVEY_ANSWER_MAX, {
    message: `An answer is 1 to ${SURVEY_ANSWER_MAX} characters`,
  });

export const surveyPayloadSchema = z
  .object({
    answers: z
      .array(answerSchema)
      .min(SURVEY_ANSWERS_MIN, `Add at least ${SURVEY_ANSWERS_MIN} answers`)
      .max(SURVEY_ANSWERS_MAX, `At most ${SURVEY_ANSWERS_MAX} answers`)
      .refine((a) => new Set(a.map((s) => s.toLowerCase())).size === a.length, {
        message: 'Answers must be different',
      }),
    multi: z.boolean().default(false),
    allowOther: z.boolean().default(false),
    deadline: z.iso.datetime({ offset: true }).nullable().default(null),
    noDeadline: z.boolean().default(false),
    resultsOpen: z.boolean().default(false),
    anonymous: z.boolean().default(true),
    showToVisitors: z.boolean().default(false),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.noDeadline) return;
    if (v.deadline !== null)
      ctx.addIssue({ code: 'custom', path: ['deadline'], message: 'No deadline means no date' });
    if (!v.resultsOpen)
      ctx.addIssue({
        code: 'custom',
        path: ['resultsOpen'],
        message: 'Results are open without a deadline',
      });
  });

export type SurveyPayload = z.infer<typeof surveyPayloadSchema>;

/** D519: a member's answer; at least one choice or an "other" text. */
export const surveyResponseBodySchema = z
  .object({
    choices: z
      .array(
        z
          .number()
          .int()
          .min(0)
          .max(SURVEY_ANSWERS_MAX - 1),
      )
      .max(SURVEY_ANSWERS_MAX),
    other: z
      .string()
      .trim()
      .min(1)
      .refine((s) => codePointLength(s) <= SURVEY_OTHER_MAX)
      .optional(),
  })
  .strict()
  .refine((v) => v.choices.length > 0 || v.other !== undefined, { message: 'Pick an answer' });

export type SurveyResponseBody = z.infer<typeof surveyResponseBodySchema>;

export const surveyResultsDetailSchema = z.object({
  otherTexts: z.array(z.string()),
  named: z
    .object({
      byAnswer: z.array(z.array(z.string().nullable())),
      other: z.array(z.object({ username: z.string().nullable(), text: z.string() })),
    })
    .nullable(),
});

export type SurveyResultsDetail = z.infer<typeof surveyResultsDetailSchema>;

const countsSchema = z.object({ counts: z.array(z.number().int()), other: z.number().int() });

export const surveyStateSchema = z.object({
  open: z.boolean(),
  resultsVisible: z.boolean(),
  total: z.number().int().nullable(),
  results: countsSchema.nullable(),
  mine: z.object({ choices: z.array(z.number().int()), other: z.string().nullable() }).nullable(),
});

export const publicSurveyStateSchema = z.object({
  open: z.boolean(),
  deadline: z.string().nullable(),
  results: countsSchema.extend({ total: z.number().int() }).nullable(),
});

export type SurveyState = z.infer<typeof surveyStateSchema>;
export type PublicSurveyState = z.infer<typeof publicSurveyStateSchema>;
