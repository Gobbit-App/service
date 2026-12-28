import { z } from 'zod';
import { uuidSchema, slugSchema, isoDateTimeSchema, httpUrlSchema } from './common';
import {
  textPayloadSchema,
  linkPayloadSchema,
  mediaPayloadSchema,
  legacyImagePayloadSchema,
  tablePayloadSchema,
  calcPayloadSchema,
  payloadWithinBudget,
} from './payloads';
import { reminderPayloadSchema, reminderStateSchema } from '../reminders/schema';
import { cardCreatorSchema } from './profile';
import { eventPayloadSchema, eventStateSchema } from '../events-cards/schema';
import { surveyPayloadSchema, surveyStateSchema } from '../surveys/schema';
import { reactionsSchema } from '../reactions';
import { pageSchema, limitSchema } from './pagination';
import { CARD_BODY_MAX, CARD_TITLE_MAX, PAYLOAD_MAX_BYTES } from '../limits';
import {
  LEGACY_IMAGE_TYPE,
  itemTypeInputs,
  itemTypes,
  itemStatuses,
  itemListStatuses,
  linkFlagStatuses,
  sourceKinds,
} from '../enums';
import { codePointLength } from '../utils/utf8-bytes';
import { entitiesSchema } from '../ingest/entities';

export const itemBodySchema = z
  .string()
  .refine((s) => codePointLength(s) <= CARD_BODY_MAX, {
    message: `Body must be at most ${CARD_BODY_MAX} characters`,
  })
  .describe(`Card body, max ${CARD_BODY_MAX} characters (Unicode code points)`);

export const itemTitleSchema = z
  .string()
  .trim()
  .min(1)
  .refine((s) => codePointLength(s) <= CARD_TITLE_MAX, {
    message: `Title must be at most ${CARD_TITLE_MAX} characters`,
  });

/** 044: a card's cover as returned; dimensions are server-owned (D408). */
export const cardCoverSchema = z.object({
  publicId: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

/** D408: input is the id only; the server reads dimensions from the asset. */
export const coverInputSchema = z.object({ publicId: z.string().min(1).max(255) }).strict();

// Common fields for item creation
const commonCreateFields = {
  title: itemTitleSchema,
  body: itemBodySchema.default(''),
  categoryIds: z
    .array(z.uuid())
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'categoryIds must be unique',
    })
    .optional(),
  sourceUrl: httpUrlSchema.optional(),
  status: z.enum(itemStatuses).optional(),
  /** D97: extracted facts (phones, addresses, …), searchable. */
  entities: entitiesSchema.optional(),
  /** D407: type support is checked in the service. */
  cover: coverInputSchema.optional(),
};

// Per-type create schemas
const textCreateSchema = z
  .object({
    type: z.literal('text'),
    payload: textPayloadSchema.default({}),
    ...commonCreateFields,
  })
  .strict();

const linkCreateSchema = z
  .object({
    type: z.literal('link'),
    payload: linkPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

const mediaCreateSchema = z
  .object({
    type: z.literal('media'),
    payload: mediaPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

/**
 * D387: old clients still send `type: 'image'`, with the flat pre-045 payload or the new one.
 * The items service normalizes it to `media` and logs `item.type_alias`.
 */
const imageAliasCreateSchema = z
  .object({
    type: z.literal(LEGACY_IMAGE_TYPE),
    payload: z.union([mediaPayloadSchema, legacyImagePayloadSchema]),
    ...commonCreateFields,
  })
  .strict();

const tableCreateSchema = z
  .object({
    type: z.literal('table'),
    payload: tablePayloadSchema,
    ...commonCreateFields,
  })
  .strict();

const calcCreateSchema = z
  .object({
    type: z.literal('calc'),
    payload: calcPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

const reminderCreateSchema = z
  .object({
    type: z.literal('reminder'),
    payload: reminderPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

const eventCreateSchema = z
  .object({
    type: z.literal('event'),
    payload: eventPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

const surveyCreateSchema = z
  .object({
    type: z.literal('survey'),
    payload: surveyPayloadSchema,
    ...commonCreateFields,
  })
  .strict();

export const itemCreateSchema = z
  .discriminatedUnion('type', [
    textCreateSchema,
    linkCreateSchema,
    mediaCreateSchema,
    imageAliasCreateSchema,
    tableCreateSchema,
    calcCreateSchema,
    reminderCreateSchema,
    eventCreateSchema,
    surveyCreateSchema,
  ])
  .superRefine((v, ctx) => {
    if (!payloadWithinBudget(v.payload)) {
      ctx.addIssue({
        code: 'custom',
        path: ['payload'],
        message: `Payload exceeds ${PAYLOAD_MAX_BYTES} bytes (UTF-8)`,
      });
    }
  })
  .describe(`Item create body; payload max ${PAYLOAD_MAX_BYTES} bytes (UTF-8)`);

export type ItemCreate = z.infer<typeof itemCreateSchema>;
export type ItemCreateInput = z.input<typeof itemCreateSchema>;
/** D387: a create body once the `image` alias is resolved to `media`. */
export type ItemCreateResolved = Exclude<ItemCreate, { type: typeof LEGACY_IMAGE_TYPE }>;

export const itemPatchSchema = z
  .object({
    /**
     * D12: the type never changes; a different one is refused with 409 type-change-not-supported.
     * D387: `image` is accepted as `media`.
     */
    type: z.enum(itemTypeInputs).optional(),
    title: itemTitleSchema.optional(),
    body: itemBodySchema.optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    categoryIds: z.array(z.uuid()).optional(),
    sourceUrl: httpUrlSchema.nullable().optional(),
    status: z.enum(itemStatuses).optional(),
    entities: entitiesSchema.optional(),
    cover: coverInputSchema.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');

export type ItemPatch = z.infer<typeof itemPatchSchema>;

/** D165: an active (not dismissed) link check flag; null for other cards and healthy links. */
export const linkHealthSchema = z.object({
  status: z.enum(linkFlagStatuses),
  checkedAt: isoDateTimeSchema,
});

export type LinkHealth = z.infer<typeof linkHealthSchema>;

export const itemSchema = z.object({
  id: uuidSchema,
  deckId: uuidSchema,
  type: z.enum(itemTypes),
  status: z.enum(itemStatuses),
  title: z.string(),
  body: z.string(),
  payload: z.record(z.string(), z.unknown()),
  entities: entitiesSchema,
  sourceUrl: z.string().nullable(),
  sourceKind: z.enum(sourceKinds),
  verifiedAt: z.string().nullable(),
  lastCheckedAt: isoDateTimeSchema.nullable(),
  createdBy: z.string().nullable(),
  /** D421: who made it; null in personal decks, placeholder when unknown. */
  creator: cardCreatorSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  categoryIds: z.array(z.string()),
  isFavorite: z.boolean(),
  /** D132: when the card was deleted; present only in the `status=deleted` listing. */
  deletedAt: isoDateTimeSchema.optional(),
  linkHealth: linkHealthSchema.nullable(),
  cover: cardCoverSchema.nullable(),
  /** D291: present only on reminder cards. */
  reminder: reminderStateSchema.optional(),
  /** 042: present only on event cards, member paths only. */
  event: eventStateSchema.optional(),
  /** 056: present only on survey cards, member paths only. */
  survey: surveyStateSchema.optional(),
  /** D661: present only on eligible cards. */
  reactions: reactionsSchema.optional(),
});

export type Item = z.infer<typeof itemSchema>;

export const itemListQuerySchema = z.object({
  category: slugSchema.optional(),
  /** D132: `deleted` lists the deck's recently deleted cards (owner/maintainer). */
  status: z.enum(itemListStatuses).default('published'),
  /** D387: `image` is accepted as `media`. */
  type: z.enum(itemTypeInputs).optional(),
  /** P3: `favorite=true` narrows the list to the caller's favorites. */
  favorite: z.enum(['true']).optional(),
  /** D165: `flag=link` lists flagged link cards (needs `item.update`; published only). */
  /** 069: `flag=to-check` lists cards due for a check (needs `item.publish`; published only). */
  flag: z.enum(['link', 'to-check']).optional(),
  cursor: z.string().min(1).optional(),
  limit: limitSchema,
});

export type ItemListQuery = z.infer<typeof itemListQuerySchema>;

export const itemPageSchema = pageSchema(itemSchema);

export type ItemPage = z.infer<typeof itemPageSchema>;
