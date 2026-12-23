import { z } from 'zod';
import { itemTypes } from '../enums';
import { codePointLength } from '../utils/utf8-bytes';

export const REPORT_REASONS = ['wrong', 'broken_link', 'inappropriate', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_STATES = ['open', 'fixed', 'dismissed', 'card_removed'] as const;
export type ReportState = (typeof REPORT_STATES)[number];

export const REPORT_NOTE_MAX = 500;
export const REPORT_DAILY_CAP = 20;
export const REPORT_VISITOR_PER_IP_PER_HOUR = 5;
export const REPORT_VISITOR_DECK_DAILY_CAP = 50;
export const REPORTS_LIST_MAX = 100;
export const REPORT_NOTICE_DAYS = 14;
export const REPORT_RETENTION_DAYS = 90;

export const reportReasonSchema = z.enum(REPORT_REASONS);

// C0/C1 controls except newline, then bidi overrides and isolates.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

export const reportNoteSchema = z
  .string()
  .transform((s) => s.replace(UNSAFE_CHARS, '').trim())
  .refine((s) => codePointLength(s) <= REPORT_NOTE_MAX, {
    message: `Note must be at most ${REPORT_NOTE_MAX} characters`,
  })
  .transform((s) => (s === '' ? null : s));

export const reportInputSchema = z
  .object({
    reason: reportReasonSchema,
    note: reportNoteSchema.nullish().transform((s) => s ?? null),
  })
  .refine((r) => r.reason !== 'other' || r.note !== null, {
    message: 'A note is required for "other"',
    path: ['note'],
  });
export type ReportInput = z.infer<typeof reportInputSchema>;

export const myReportSchema = z.object({
  id: z.uuid(),
  reason: reportReasonSchema,
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MyReport = z.infer<typeof myReportSchema>;

const reporterSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('member'), name: z.string() }),
  z.object({ kind: z.literal('former_member') }),
  z.object({ kind: z.literal('visitor') }),
]);

export const reportsListSchema = z.object({
  data: z.array(
    z.object({
      item: z.object({
        id: z.uuid(),
        title: z.string(),
        type: z.enum(itemTypes),
        href: z.string(),
      }),
      latestAt: z.string(),
      reports: z.array(
        z.object({
          id: z.uuid(),
          reason: reportReasonSchema,
          note: z.string().nullable(),
          createdAt: z.string(),
          reporter: reporterSchema,
        }),
      ),
    }),
  ),
  truncated: z.boolean(),
});
export type ReportsList = z.infer<typeof reportsListSchema>;

export const closeReportsSchema = z.object({ outcome: z.enum(['fixed', 'dismissed']) });
export type CloseReports = z.infer<typeof closeReportsSchema>;

export const reportFixedEntrySchema = z.object({
  reportId: z.uuid(),
  itemId: z.uuid(),
  deckSlug: z.string(),
  title: z.string(),
  closedAt: z.string(),
});
export type ReportFixedEntry = z.infer<typeof reportFixedEntrySchema>;

export const reportsMadeEntrySchema = z.object({
  itemId: z.uuid(),
  deckSlug: z.string(),
  reason: reportReasonSchema,
  note: z.string().nullable(),
  state: z.enum(REPORT_STATES),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
});
export type ReportsMadeEntry = z.infer<typeof reportsMadeEntrySchema>;
