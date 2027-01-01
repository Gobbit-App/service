import { z } from 'zod';
import { httpUrlSchema, isoDateTimeSchema, uuidSchema } from './common';
import { itemSchema } from './item';
import { memberSummarySchema } from './profile';
import { linkPreviewSchema } from './media';
import { LINK_IMAGE_CANDIDATES_MAX } from '../links/constants';
import { isTimeZone } from '../reminders/schema';
import { LEGACY_IMAGE_TYPE } from '../enums';
import {
  autoPublishOutcomes,
  eventDateSources,
  eventZoneSources,
  extractionFallbacks,
  surveyExtractFallbackReasons,
  ingestFailureCodes,
  dedupActions,
  dedupVias,
  ingestCardTypes,
  ingestChannels,
  ingestJobStatuses,
  ingestUnusedReasons,
  INGEST_TEXT_MAX,
  INGEST_TITLE_MAX,
  INGEST_TOKEN_LABEL_MAX,
} from '../ingest/constants';

/** D374: an IANA zone name sent with a share. */
export const ingestTimeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isTimeZone, { message: 'Unknown time zone' });

/**
 * D93: POST /ingest fields (JSON body, or the text fields of a multipart body).
 * `deckId` accepts a deck id or slug; omitted → the token's deck, else `me`.
 * Images arrive only as multipart `files`; the service checks "something to ingest".
 */
export const ingestRequestSchema = z.object({
  deckId: z.string().trim().min(1).max(100).optional(),
  text: z.string().max(INGEST_TEXT_MAX).optional(),
  url: httpUrlSchema.optional(),
  title: z.string().max(INGEST_TITLE_MAX).optional(),
  /** Session callers say `pwa` (share target) or `paste`; token callers are always `shortcut`. */
  channel: z.enum(['pwa', 'paste']).optional(),
  /** D374: the sharer's IANA zone, used to read event times that carry no offset. */
  timeZone: ingestTimeZoneSchema.optional(),
  /** `false` saves the share as is, without AI, even for a member who has it; never turns AI on. */
  smartShare: z.boolean().optional(),
});
export type IngestRequest = z.infer<typeof ingestRequestSchema>;

export const ingestAcceptedSchema = z.object({
  id: uuidSchema,
  status: z.enum(ingestJobStatuses),
});
export type IngestAccepted = z.infer<typeof ingestAcceptedSchema>;

/** An uploaded image as kept on the job (D101). */
export const ingestImageSchema = z.object({
  publicId: z.string(),
  bytes: z.number().int().nonnegative(),
  mime: z.string(),
});
export type IngestImage = z.infer<typeof ingestImageSchema>;

/**
 * D395: the one PDF, audio or video file a share is proposed as, with the facts the provider
 * reported on the server upload (D390: server uploads report their own facts).
 */
export const ingestFileSchema = z.object({
  publicId: z.string(),
  kind: z.enum(['pdf', 'audio', 'video']),
  bytes: z.number().int().nonnegative(),
  mime: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  durationMs: z.number().int().positive().optional(),
  pages: z.number().int().positive().optional(),
  /** The name the file was shared with (title fallback, D395); never public (D397). */
  fileName: z.string().optional(),
});
export type IngestRawFile = z.infer<typeof ingestFileSchema>;

/** FR-027: a shared file that wasn't used, and why (shown on the share's status). */
export const ingestUnusedFileSchema = z.object({
  mime: z.string(),
  bytes: z.number().int().nonnegative(),
  reason: z.enum(ingestUnusedReasons),
});
export type IngestUnusedFile = z.infer<typeof ingestUnusedFileSchema>;

/** D94: what was shared, before any processing. */
export const ingestRawSchema = z.object({
  text: z.string().optional(),
  url: z.string().optional(),
  title: z.string().optional(),
  /** D395/D398: every photo used, in share order (a gallery proposal). */
  images: z.array(ingestImageSchema),
  /** D395: the PDF, audio or video file the share is proposed as. */
  file: ingestFileSchema.optional(),
  /** FR-027: files not used. */
  unused: z.array(ingestUnusedFileSchema).optional(),
  /** D374: the sharer's zone, when the share sent one. */
  timeZone: z.string().optional(),
  /** Set to `false` when the sharer turned AI off for this share. */
  smartShare: z.literal(false).optional(),
  /** D729: the sender had passed a second step; written by the server only. */
  stepPassed: z.literal(true).optional(),
});
export type IngestRaw = z.infer<typeof ingestRawSchema>;

export const openGraphSchema = z.object({
  title: z.string().nullable(),
  description: z.string().nullable(),
  image: z.string().nullable(),
  siteName: z.string().nullable(),
});
export type OpenGraph = z.infer<typeof openGraphSchema>;

/** D370: the one schema.org Event a fetched page describes. */
export const structuredEventSchema = z.object({
  name: z.string().nullable(),
  startDate: z.string(),
  endDate: z.string().nullable(),
  location: z.string().nullable(),
  url: z.string().nullable(),
  /** D405: the page says the event repeats every year (`eventSchedule` P1Y / yearly / annually). */
  yearly: z.boolean().optional(),
});
export type StructuredEvent = z.infer<typeof structuredEventSchema>;

export const fetchFallbacks = ['none', 'og', 'shared_text', 'skipped'] as const;
export type FetchFallback = (typeof fetchFallbacks)[number];

/** D102: the normalized source the extractor sees. */
export const normalizedSourceSchema = z.object({
  text: z.string(),
  url: z.string().optional(),
  pageTitle: z.string().nullable().optional(),
  og: openGraphSchema.optional(),
  lang: z.string().nullable().optional(),
  /** Derived JPEG URLs the model sees (D101). */
  images: z.array(z.string()),
  /** D346: the builder's preview (after the locked-host rule); absent on pre-041 jobs. */
  linkPreview: linkPreviewSchema.optional(),
  /** D370: the page's one schema.org Event; absent when it has none or several. */
  structuredEvent: structuredEventSchema.optional(),
  /** D370: how many distinct schema.org Events the page has (only when > 0). */
  structuredEventCount: z.number().int().nonnegative().optional(),
  /** D344: ordered preview image URLs, passed to the snapshot job. */
  imageCandidates: z.array(z.string()).max(LINK_IMAGE_CANDIDATES_MAX).optional(),
  fetch: z.object({
    status: z.number().int().nullable(),
    finalUrl: z.string().nullable(),
    ms: z.number().int().nonnegative(),
    fallback: z.enum(fetchFallbacks),
    error: z.string().nullable().optional(),
  }),
});
export type NormalizedSource = z.infer<typeof normalizedSourceSchema>;

/** D105: what the extraction decided, kept on the job. */
export const extractionSummarySchema = z.object({
  model: z.string(),
  escalated: z.boolean(),
  /** D387: jobs extracted before 045 say `image`. */
  type: z.enum([...ingestCardTypes, LEGACY_IMAGE_TYPE]),
  confidence: z.number().min(0).max(1),
  language: z.string(),
  categoryIds: z.array(z.string()),
  newCategory: z.string().nullable(),
  /** D355: the model's answer was unusable; the card was built from the page preview. */
  fallback: z.enum(extractionFallbacks).optional(),
  /** D456: the shared text was cut to fit the model's input. */
  bodyCut: z.boolean().optional(),
  /** D529: what the survey rules decided for a share tried as a survey. */
  survey: z
    .discriminatedUnion('outcome', [
      z.object({
        outcome: z.literal('survey_proposed'),
        deadline: z.enum(['kept', 'dropped', 'none']),
      }),
      z.object({
        outcome: z.literal('survey_fallback'),
        reason: z.enum(surveyExtractFallbackReasons),
      }),
    ])
    .optional(),
  /** D375: for an event proposal, where its date came from and which zone read it. */
  event: z
    .object({ dateSource: z.enum(eventDateSources), zoneSource: z.enum(eventZoneSources) })
    .optional(),
});
export type ExtractionSummary = z.infer<typeof extractionSummarySchema>;

/** D103: the dedup verdict, kept on the job. */
export const dedupVerdictSchema = z.object({
  action: z.enum(dedupActions),
  itemId: uuidSchema.nullable(),
  similarity: z.number().nullable(),
  via: z.enum(dedupVias),
});
export type DedupVerdict = z.infer<typeof dedupVerdictSchema>;

/** D109: GET /ingest/{id}, the debug view (sharer or deck publisher). */
export const ingestJobSchema = z.object({
  id: uuidSchema,
  deckId: uuidSchema,
  userId: uuidSchema.nullable(),
  channel: z.enum(ingestChannels),
  clientLabel: z.string().nullable(),
  status: z.enum(ingestJobStatuses),
  raw: ingestRawSchema.nullable(),
  normalized: normalizedSourceSchema.nullable(),
  extraction: extractionSummarySchema.nullable(),
  dedup: dedupVerdictSchema.nullable(),
  resultItemId: uuidSchema.nullable(),
  error: z.string().nullable(),
  failureCode: z.enum(ingestFailureCodes).nullable(),
  autoPublish: z.enum(autoPublishOutcomes).nullable(),
  attempts: z.number().int(),
  retryCount: z.number().int(),
  /** Σ llm_calls.cost_usd for this job. */
  costUsd: z.number(),
  reviewedBy: uuidSchema.nullable(),
  reviewedAt: isoDateTimeSchema.nullable(),
  finishedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type IngestJob = z.infer<typeof ingestJobSchema>;

/** D106: one proposal in the review queue. */
export const reviewEntrySchema = z.object({
  item: itemSchema,
  job: z
    .object({
      id: uuidSchema,
      channel: z.enum(ingestChannels),
      sharedBy: memberSummarySchema.extend({ displayName: z.string() }).nullable(),
      /** The AI app that made a direct proposal (`mcp` channel), e.g. "Claude". */
      clientLabel: z.string().nullable(),
      createdAt: isoDateTimeSchema,
      dedup: dedupVerdictSchema.nullable(),
      newCategory: z.string().nullable(),
      /** The shared URL, or the first characters of the shared text. */
      sourcePreview: z.string().nullable(),
      /** D193: why a publisher's share was not published directly (FR-011). */
      autoPublish: z.enum(autoPublishOutcomes).nullable(),
      /** D355: `preview` → the assistant couldn't read the share; filled from the page preview. */
      extractionFallback: z.enum(extractionFallbacks).nullable(),
      /** D456: the shared text was cut before extraction. */
      extractionBodyCut: z.boolean(),
    })
    .nullable(),
  /** The card a `possible_duplicate` / `update` verdict points at, when still visible. */
  target: itemSchema.nullable(),
});
export type ReviewEntry = z.infer<typeof reviewEntrySchema>;

export const reviewListSchema = z.object({
  data: z.array(reviewEntrySchema),
  count: z.number().int().nonnegative(),
});
export type ReviewList = z.infer<typeof reviewListSchema>;

export const reviewCountSchema = z.object({
  count: z.number().int().nonnegative(),
  /** 064: distinct cards with open reports. */
  reports: z.number().int().nonnegative(),
});
export type ReviewCount = z.infer<typeof reviewCountSchema>;

/** D106: POST /items/{id}/publish. */
export const publishRequestSchema = z
  .object({
    mode: z.enum(['new', 'update']).default('new'),
    /** Create the job's suggested `newCategory` and add the card to it. */
    createCategory: z.boolean().optional(),
  })
  .strict();
export type PublishRequest = z.infer<typeof publishRequestSchema>;

/** D99: an ingest token as listed in settings (never the secret). */
export const ingestTokenSchema = z.object({
  id: uuidSchema,
  label: z.string(),
  prefix: z.string(),
  deckId: uuidSchema.nullable(),
  lastUsedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type IngestToken = z.infer<typeof ingestTokenSchema>;

export const ingestTokenListSchema = z.object({ data: z.array(ingestTokenSchema) });
export type IngestTokenList = z.infer<typeof ingestTokenListSchema>;

export const ingestTokenCreateSchema = z
  .object({
    label: z.string().trim().min(1).max(INGEST_TOKEN_LABEL_MAX),
    deckId: uuidSchema.optional(),
  })
  .strict();
export type IngestTokenCreate = z.infer<typeof ingestTokenCreateSchema>;

/** Returned once on create: the only time the plain token leaves the server. */
export const ingestTokenCreatedSchema = ingestTokenSchema.extend({ token: z.string() });
export type IngestTokenCreated = z.infer<typeof ingestTokenCreatedSchema>;
