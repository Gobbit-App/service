import { z } from 'zod';
import { deckKinds } from './enums';
import { uuidSchema } from './schemas/common';
import { LANGUAGES } from './i18n';

export const deckDomainStatuses = ['pending', 'active', 'failed'] as const;

export const assignRefusals = [
  'personal_deck',
  'apex',
  'invalid_hostname',
  'main_domain',
  'hostname_taken',
  'deck_has_domain',
  'deck_not_found',
  'not_configured',
  'provider_error',
] as const;

export const restoreRefusals = ['not_ready', 'not_failed', 'provider_error'] as const;

export const deckDomainSchema = z.object({
  hostname: z.string(),
  status: z.enum(deckDomainStatuses),
  /** Present only while the domain is active. */
  url: z.string().optional(),
});

export const assignDomainSchema = z.object({ deckId: uuidSchema, hostname: z.string().min(1) });

export const adminDomainSchema = z.object({
  id: uuidSchema,
  deck: z.object({
    id: uuidSchema,
    name: z.string(),
    slug: z.string(),
    // The contract's `visibility` is the deck kind.
    visibility: z.enum(deckKinds),
  }),
  hostname: z.string(),
  status: z.enum(deckDomainStatuses),
  checkedAt: z.string().nullable(),
  statusChangedAt: z.string(),
  createdAt: z.string(),
});

export const adminDomainListSchema = z.object({
  configured: z.boolean(),
  cnameTarget: z.string().nullable(),
  domains: z.array(adminDomainSchema),
});

/** Config DTO: set only when the request arrived on a deck's own domain. */
export const hostSchema = z
  .object({
    deckId: uuidSchema,
    slug: z.string(),
    name: z.string(),
    language: z.enum(LANGUAGES),
    mainUrl: z.string(),
  })
  .nullable();

export type DeckDomain = z.infer<typeof deckDomainSchema>;
export type AdminDomain = z.infer<typeof adminDomainSchema>;
