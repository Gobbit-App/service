import { z } from 'zod';
import { nameSchema, slugSchema } from './common';
import { categorySchema } from './category';
import { memberSummarySchema } from './profile';
import { deckKinds, memberRoles } from '../enums';
import { RESERVED_DECK_SLUG } from '../decks';
import { LANGUAGES } from '../i18n';
import { deckDomainSchema } from '../deck-domain';

export const deckLanguageSchema = z.enum(LANGUAGES);

/** A user-chosen deck slug; `me` is reserved for the personal deck (Phase 3B). */
const deckSlugSchema = slugSchema.refine((slug) => slug !== RESERVED_DECK_SLUG, {
  message: `"${RESERVED_DECK_SLUG}" is reserved`,
});

export const deckSchema = z.object({
  id: z.string(),
  kind: z.enum(deckKinds),
  slug: z.string(),
  name: z.string(),
  isPublic: z.boolean(),
  /** Phase 3B: true for the caller's personal deck, whose `slug` is always `me`. */
  isDefault: z.boolean(),
  /** D192: publishers' shares skip review when they pass the reviewer's checks. */
  autoPublishShares: z.boolean(),
  language: deckLanguageSchema,
  surveysPublic: z.boolean(),
  ownerAccountId: z.string().nullable(),
  /** 062: the deck's own domain, null when it has none. */
  domain: deckDomainSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** D33: the caller's role on this deck. */
  role: z.enum(memberRoles),
  /** D721: the stored role, present only while `role` is lowered for want of a second step. */
  heldRole: z.enum(['maintainer', 'owner']).optional(),
});

export const deckWithCategoriesSchema = deckSchema.extend({
  categories: z.array(categorySchema),
});

/** D479: first-run welcome state for an invited member; null once dismissed or for non-invitees. */
export const deckWelcomeSchema = z.object({
  membershipId: z.string(),
  inviter: memberSummarySchema.nullable(),
});

/** 057: first-run note on the member's own deck; null until it is closed. */
export const ownDeckNoteSchema = z.object({ welcomeClosedAt: z.string().datetime() });

export const deckDetailSchema = deckSchema.extend({
  welcome: deckWelcomeSchema.nullable(),
  ownDeckNote: ownDeckNoteSchema.nullable(),
});

export const deckCreateSchema = z
  .object({
    name: nameSchema,
    slug: deckSlugSchema.optional(),
    kind: z.enum(deckKinds).optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

export const deckPatchSchema = z
  .object({
    name: nameSchema.optional(),
    slug: deckSlugSchema.optional(),
    isPublic: z.boolean().optional(),
    /** D192: owners only. */
    autoPublishShares: z.boolean().optional(),
    language: deckLanguageSchema.optional(),
    /** Communal decks only; owners only. */
    surveysPublic: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');

export const deckListSchema = z.object({
  data: z.array(deckSchema),
});

export type Deck = z.infer<typeof deckSchema>;
export type DeckWithCategories = z.infer<typeof deckWithCategoriesSchema>;
export type DeckWelcome = z.infer<typeof deckWelcomeSchema>;
export type OwnDeckNote = z.infer<typeof ownDeckNoteSchema>;
export type DeckDetail = z.infer<typeof deckDetailSchema>;
export type DeckCreate = z.infer<typeof deckCreateSchema>;
export type DeckPatch = z.infer<typeof deckPatchSchema>;
