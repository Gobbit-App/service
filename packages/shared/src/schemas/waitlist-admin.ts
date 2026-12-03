import { z } from 'zod';
import { memberRoles, waitlistKinds, waitlistSources, waitlistStatuses } from '../enums';
import { ADMIN_WAITLIST_PAGE_DEFAULT, ADMIN_WAITLIST_PAGE_MAX } from '../waitlist/constants';

const inviteRoles = ['reader', 'editor'] as const;
const deckSkipReasons = [
  'already_invited',
  'already_member',
  'account_exists',
  'admin_address',
] as const;

/** 032: `GET /admin/waitlist`; the confirmed queue is the default view. */
export const adminWaitlistQuerySchema = z.object({
  status: z.enum(waitlistStatuses).default('confirmed'),
  kind: z.enum(waitlistKinds).optional(),
  cursor: z.string().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADMIN_WAITLIST_PAGE_MAX)
    .default(ADMIN_WAITLIST_PAGE_DEFAULT),
});

/** 032: one entry as platform admins see it (the only DTO carrying a waitlist email). */
export const adminWaitlistEntrySchema = z.object({
  id: z.string(),
  email: z.string(),
  kind: z.enum(waitlistKinds),
  note: z.string().nullable(),
  source: z.enum(waitlistSources),
  status: z.enum(waitlistStatuses),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  invitedAt: z.string().nullable(),
  removedAt: z.string().nullable(),
  invitedBy: z.object({ id: z.string(), displayName: z.string() }).nullable(),
  deck: z.object({ id: z.string(), name: z.string() }).nullable(),
  role: z.enum(inviteRoles).nullable(),
  inviteExpiresAt: z.string().nullable(),
  inviteMailedAt: z.string().nullable(),
  registeredAt: z.string().nullable(),
});

export const adminWaitlistCountsSchema = z.object({
  pending: z.number().int(),
  confirmed: z.number().int(),
  invited: z.number().int(),
  removed: z.number().int(),
  registered: z.number().int(),
});

/** 055: optional invite body; a deck rides along only with its role (D532). Any member role parses so the service can answer 409 invite-role. */
export const adminWaitlistInviteBodySchema = z
  .object({ deckId: z.string().uuid().optional(), role: z.enum(memberRoles).optional() })
  .strict()
  .refine((b) => !b.deckId || b.role, { message: 'role is required with deckId', path: ['role'] });

export const adminDeckListSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string(), slug: z.string() })),
});

/** `counts` follow the `kind` filter, never the status one (they label the tabs). */
export const adminWaitlistPageSchema = z.object({
  items: z.array(adminWaitlistEntrySchema),
  nextCursor: z.string().nullable(),
  counts: adminWaitlistCountsSchema,
});

/** `mailSent: false` = invited and registered, but the email failed; call again to resend. */
export const adminWaitlistInviteResultSchema = z.object({
  entry: adminWaitlistEntrySchema,
  mailSent: z.boolean(),
  deckSkipped: z.enum(deckSkipReasons).nullable(),
});

export type AdminWaitlistInviteBody = z.infer<typeof adminWaitlistInviteBodySchema>;
export type AdminDeckList = z.infer<typeof adminDeckListSchema>;
export type AdminWaitlistQuery = z.infer<typeof adminWaitlistQuerySchema>;
export type AdminWaitlistQueryInput = z.input<typeof adminWaitlistQuerySchema>;
export type AdminWaitlistEntry = z.infer<typeof adminWaitlistEntrySchema>;
export type AdminWaitlistCounts = z.infer<typeof adminWaitlistCountsSchema>;
export type AdminWaitlistPage = z.infer<typeof adminWaitlistPageSchema>;
export type AdminWaitlistInviteResult = z.infer<typeof adminWaitlistInviteResultSchema>;
