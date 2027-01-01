import { pgTable, uuid, text, boolean, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { magicLinkPurposeEnum, tstz } from './common';
import { deckDomains } from './deck-domains';
import { memberships } from './memberships';
import { deckInviteLinks } from './deck-invite-links';
import { deckInvites } from './deck-invites';
import { waitlistEntries } from './waitlist-entries';

/** D23: single-use sign-in and invite links; only the sha256 of the token is stored. */
export const magicLinks = pgTable(
  'magic_links',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    tokenHash: text().notNull(),
    purpose: magicLinkPurposeEnum().notNull(),
    membershipId: uuid().references(() => memberships.id, { onDelete: 'cascade' }),
    inviteLinkId: uuid().references(() => deckInviteLinks.id, { onDelete: 'set null' }),
    deckInviteId: uuid().references(() => deckInvites.id, { onDelete: 'cascade' }),
    waitlistEntryId: uuid().references(() => waitlistEntries.id, { onDelete: 'cascade' }),
    domainId: uuid().references(() => deckDomains.id, { onDelete: 'cascade' }),
    next: text(),
    setsPassword: boolean().notNull().default(false),
    expiresAt: tstz().notNull(),
    usedAt: tstz(),
    secondStepAt: tstz(),
    requestedIp: text(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('magic_links_domain_id_idx').on(t.domainId),
    check(
      'magic_links_handoff_domain',
      sql`${t.purpose}::text <> 'handoff' or ${t.domainId} is not null`,
    ),
    uniqueIndex('magic_links_token_hash_uq').on(t.tokenHash),
    index('magic_links_email_created_at_idx').on(t.email, t.createdAt),
    check(
      'magic_links_second_step_handoff',
      sql`${t.secondStepAt} is null or ${t.purpose}::text = 'handoff'`,
    ),
    check(
      'magic_links_invite_link_sign_in',
      sql`${t.inviteLinkId} is null or ${t.purpose} = 'sign_in'`,
    ),
    check(
      'magic_links_deck_invite_invite',
      sql`${t.deckInviteId} is null or ${t.purpose} = 'invite'`,
    ),
    check(
      'magic_links_waitlist_sign_in',
      sql`${t.waitlistEntryId} is null or ${t.purpose} = 'sign_in'`,
    ),
    check(
      'magic_links_sets_password_sign_in',
      sql`not ${t.setsPassword} or (${t.purpose} = 'sign_in' and ${t.domainId} is null)`,
    ),
  ],
);
