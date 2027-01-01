import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { roleInForce } from '../access/authorize';
import type { MemberRole } from '@gobbit/shared';
import {
  analyticsConsentEvents,
  authenticatorApps,
  categories,
  deckInvites,
  decks,
  eventMutes,
  favorites,
  googleIdentities,
  passwordCredentials,
  ingestJobs,
  ingestTokens,
  itemCategories,
  itemReactions,
  items,
  memberships,
  passkeys,
  pushSubscriptions,
  recoveryCodes,
  rememberedDevices,
  searchQueries,
  sessions,
  surveyResponses,
  users,
  type DbExecutor,
} from '@gobbit/db';
import {
  byRole,
  itemHasVisibleCategory,
  itemRevealedWhere,
  visibleCategoriesWhere,
  type DeckRole,
} from '../access/visibility';
import { createReportsRepo } from './reports.repo';

export interface ExportDeck {
  id: string;
  name: string;
  kind: 'personal' | 'shared' | 'communal';
  role: MemberRole;
  joinedAt: Date;
}

const visibleItems = (decksIn: DeckRole[]) =>
  byRole(decksIn, items.deckId, (role) =>
    and(itemHasVisibleCategory(role), itemRevealedWhere(role)),
  );

/** The person's own live cards: a reminder they wrote stays theirs before its reveal (D292), so no reveal filter. */
const ownCards = (userId: string, decksIn: DeckRole[]) =>
  and(
    eq(items.createdBy, userId),
    isNull(items.deletedAt),
    byRole(decksIn, items.deckId, (role) => itemHasVisibleCategory(role)),
  );

/** Read-only queries for one person's export (060); nothing here writes. */
export function createAccountExportRepo(db: DbExecutor) {
  return {
    async profile(userId: string) {
      const [row] = await db
        .select({
          email: users.email,
          username: users.username,
          firstName: users.firstName,
          lastName: users.lastName,
          location: users.location,
          avatar: users.avatar,
          createdAt: users.createdAt,
          registeredVia: users.registeredVia,
          reminderEmails: users.reminderEmails,
          analyticsConsent: users.analyticsConsent,
        })
        .from(users)
        .where(eq(users.id, userId));
      const history = await db
        .select({ state: analyticsConsentEvents.toValue, at: analyticsConsentEvents.createdAt })
        .from(analyticsConsentEvents)
        .where(eq(analyticsConsentEvents.userId, userId))
        .orderBy(asc(analyticsConsentEvents.createdAt));
      return { ...row, consentHistory: history };
    },

    /** Live decks the person is a member of (owned decks count as owner), oldest first. */
    async decks(userId: string, accountId: string, stepPassed: boolean): Promise<ExportDeck[]> {
      const owned = await db
        .select({ id: decks.id, name: decks.name, kind: decks.kind, joinedAt: decks.createdAt })
        .from(decks)
        .where(and(eq(decks.ownerAccountId, accountId), isNull(decks.deletedAt)));
      const shared = await db
        .select({
          id: decks.id,
          name: decks.name,
          kind: decks.kind,
          role: memberships.role,
          joinedAt: memberships.acceptedAt,
        })
        .from(memberships)
        .innerJoin(decks, eq(decks.id, memberships.deckId))
        .where(
          and(
            eq(memberships.userId, userId),
            sql`${memberships.acceptedAt} is not null`,
            isNull(memberships.deletedAt),
            isNull(decks.deletedAt),
            or(isNull(decks.ownerAccountId), ne(decks.ownerAccountId, accountId)),
          ),
        );
      return [
        ...owned.map((d) => ({ ...d, role: 'owner' as const })),
        ...shared.map((d) => ({ ...d, joinedAt: d.joinedAt! })),
      ]
        .map((d) => ({ ...d, role: roleInForce(d.role, d.kind, stepPassed) }))
        .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
    },

    /** Cards the person created that are live and visible to them, with their favorite flag. */
    async cards(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({
          id: items.id,
          deckId: items.deckId,
          type: items.type,
          status: items.status,
          title: items.title,
          body: items.body,
          payload: items.payload,
          cover: items.cover,
          sourceUrl: items.sourceUrl,
          sourceKind: items.sourceKind,
          createdAt: items.createdAt,
          updatedAt: items.updatedAt,
          favorite: sql<boolean>`exists (select 1 from ${favorites} f where f.item_id = ${items.id} and f.user_id = ${userId})`,
        })
        .from(items)
        .where(ownCards(userId, decksIn))
        .orderBy(asc(items.createdAt), asc(items.id));
    },

    /** Names of the live categories each card is filed in, as the person's role can see them. */
    async cardCategories(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({ itemId: itemCategories.itemId, name: categories.name })
        .from(itemCategories)
        .innerJoin(categories, eq(categories.id, itemCategories.categoryId))
        .where(
          and(
            inArray(
              itemCategories.itemId,
              db.select({ id: items.id }).from(items).where(ownCards(userId, decksIn)),
            ),
            isNull(categories.deletedAt),
            byRole(decksIn, categories.deckId, visibleCategoriesWhere),
          ),
        )
        .orderBy(asc(categories.position), asc(categories.name));
    },

    async personalDeckCategories(deckId: string) {
      return db
        .select({ name: categories.name })
        .from(categories)
        .where(and(eq(categories.deckId, deckId), isNull(categories.deletedAt)))
        .orderBy(asc(categories.position), asc(categories.name));
    },

    /** Favorites on cards other people made: deck and title only. */
    async favoritesOnOthers(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({ deckId: items.deckId, title: items.title })
        .from(favorites)
        .innerJoin(items, eq(items.id, favorites.itemId))
        .where(
          and(
            eq(favorites.userId, userId),
            isNull(items.deletedAt),
            or(isNull(items.createdBy), ne(items.createdBy, userId)),
            visibleItems(decksIn),
          ),
        )
        .orderBy(asc(favorites.createdAt));
    },

    /** The person's reactions (066), on their own cards too: deck, title and kind only. */
    async reactions(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({ deckId: items.deckId, title: items.title, kind: itemReactions.kind })
        .from(itemReactions)
        .innerJoin(items, eq(items.id, itemReactions.itemId))
        .where(
          and(eq(itemReactions.userId, userId), isNull(items.deletedAt), visibleItems(decksIn)),
        )
        .orderBy(asc(itemReactions.createdAt));
    },

    async eventMutes(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({ deckId: items.deckId, card: items.title, at: eventMutes.updatedAt })
        .from(eventMutes)
        .innerJoin(items, eq(items.id, eventMutes.itemId))
        .where(
          and(
            eq(eventMutes.userId, userId),
            eq(eventMutes.muted, true),
            isNull(items.deletedAt),
            visibleItems(decksIn),
          ),
        )
        .orderBy(asc(eventMutes.updatedAt));
    },

    /** Answers with the survey payload, so the service can turn choice indexes into answer text. */
    async surveyAnswers(userId: string, decksIn: DeckRole[]) {
      if (decksIn.length === 0) return [];
      return db
        .select({
          deckId: items.deckId,
          survey: items.title,
          payload: items.payload,
          choices: surveyResponses.choices,
          other: surveyResponses.other,
          at: surveyResponses.createdAt,
        })
        .from(surveyResponses)
        .innerJoin(items, eq(items.id, surveyResponses.itemId))
        .where(
          and(eq(surveyResponses.userId, userId), isNull(items.deletedAt), visibleItems(decksIn)),
        )
        .orderBy(asc(surveyResponses.createdAt));
    },

    async sharesSent(userId: string) {
      return db
        .select({
          channel: ingestJobs.channel,
          deck: decks.name,
          at: ingestJobs.createdAt,
          status: ingestJobs.status,
        })
        .from(ingestJobs)
        .innerJoin(decks, eq(decks.id, ingestJobs.deckId))
        .where(and(eq(ingestJobs.userId, userId), isNull(decks.deletedAt)))
        .orderBy(asc(ingestJobs.createdAt));
    },

    /** Address invites the person sent (never invite links, never the address). */
    async invitesSent(userId: string) {
      const typed = await db
        .select({
          deck: decks.name,
          role: deckInvites.role,
          at: deckInvites.invitedAt,
          expiresAt: deckInvites.expiresAt,
          convertedAt: deckInvites.convertedAt,
          cancelledAt: deckInvites.cancelledAt,
        })
        .from(deckInvites)
        .innerJoin(decks, eq(decks.id, deckInvites.deckId))
        .where(and(eq(deckInvites.invitedBy, userId), isNull(decks.deletedAt)));
      const existing = await db
        .select({
          deck: decks.name,
          role: memberships.role,
          at: memberships.invitedAt,
          expiresAt: memberships.expiresAt,
          convertedAt: memberships.acceptedAt,
          cancelledAt: memberships.deletedAt,
        })
        .from(memberships)
        .innerJoin(decks, eq(decks.id, memberships.deckId))
        .where(
          and(
            eq(memberships.invitedBy, userId),
            eq(memberships.invitedByEmail, true),
            ne(memberships.userId, userId),
            isNull(decks.deletedAt),
          ),
        );
      return [...typed, ...existing].sort((a, b) => a.at.getTime() - b.at.getTime());
    },

    /** 064: the person's own reports; visitor reports are linked to nobody. */
    reportsMade: (userId: string) => createReportsRepo(db).listMadeByMember(userId),

    async searches(userId: string) {
      return db
        .select({ query: searchQueries.qNormalized, at: searchQueries.createdAt })
        .from(searchQueries)
        .where(and(eq(searchQueries.userId, userId), ne(searchQueries.mode, 'public')))
        .orderBy(desc(searchQueries.createdAt));
    },

    /** Live sessions: userAgent is raw, the service reduces it to a browser name. */
    async sessions(userId: string) {
      return db
        .select({
          createdAt: sessions.createdAt,
          lastSeenAt: sessions.lastSeenAt,
          userAgent: sessions.userAgent,
        })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, userId),
            isNull(sessions.revokedAt),
            sql`${sessions.expiresAt} > now()`,
          ),
        )
        .orderBy(asc(sessions.createdAt));
    },

    async pushSubscriptions(userId: string) {
      return db
        .select({ createdAt: pushSubscriptions.createdAt })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId))
        .orderBy(asc(pushSubscriptions.createdAt));
    },

    async ingestTokens(userId: string) {
      return db
        .select({
          label: ingestTokens.label,
          createdAt: ingestTokens.createdAt,
          lastUsedAt: ingestTokens.lastUsedAt,
        })
        .from(ingestTokens)
        .where(and(eq(ingestTokens.userId, userId), isNull(ingestTokens.revokedAt)))
        .orderBy(asc(ingestTokens.createdAt));
    },

    async googleIdentity(userId: string) {
      const [row] = await db
        .select({ linkedAt: googleIdentities.createdAt })
        .from(googleIdentities)
        .where(eq(googleIdentities.userId, userId));
      return row ?? null;
    },

    async passwordCredential(userId: string) {
      const [row] = await db
        .select({ setAt: passwordCredentials.createdAt, changedAt: passwordCredentials.updatedAt })
        .from(passwordCredentials)
        .where(eq(passwordCredentials.userId, userId));
      return row ?? null;
    },

    /** 072: dates only; the sealed key, hashes and credential ids are never selected. */
    async secondStep(userId: string) {
      const [app] = await db
        .select({
          createdAt: authenticatorApps.createdAt,
          confirmedAt: authenticatorApps.confirmedAt,
          lastUsedAt: authenticatorApps.lastUsedAt,
        })
        .from(authenticatorApps)
        .where(eq(authenticatorApps.userId, userId));
      return {
        authenticatorApp: app ?? null,
        passkeys: await db
          .select({ createdAt: passkeys.createdAt, lastUsedAt: passkeys.lastUsedAt })
          .from(passkeys)
          .where(eq(passkeys.userId, userId))
          .orderBy(asc(passkeys.createdAt)),
        recoveryCodes: await db
          .select({ createdAt: recoveryCodes.createdAt, usedAt: recoveryCodes.usedAt })
          .from(recoveryCodes)
          .where(eq(recoveryCodes.userId, userId))
          .orderBy(asc(recoveryCodes.createdAt)),
        rememberedDevices: await db
          .select({
            passedAt: rememberedDevices.passedAt,
            expiresAt: rememberedDevices.expiresAt,
          })
          .from(rememberedDevices)
          .where(eq(rememberedDevices.userId, userId))
          .orderBy(asc(rememberedDevices.passedAt)),
      };
    },
  };
}

export type AccountExportRepo = ReturnType<typeof createAccountExportRepo>;
