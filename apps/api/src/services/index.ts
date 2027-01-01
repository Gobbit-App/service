import { type Db, type DbTx } from '@gobbit/db';
import type { Env } from '../env';
import type { Mailer } from '../mail/mailer';
import { createClosedAddressMailer } from '../mail/closed-address-mailer';
import { MAIL_DECISION_LEVELS, type MailDecisions } from '../mail/mail.events';
import { createDecksRepo } from '../repositories/decks.repo';
import { createCategoriesRepo } from '../repositories/categories.repo';
import { createItemsRepo } from '../repositories/items.repo';
import { createFavoritesRepo } from '../repositories/favorites.repo';
import { createReactionsRepo } from '../repositories/reactions.repo';
import { createUsersRepo } from '../repositories/users.repo';
import { createMembershipsRepo } from '../repositories/memberships.repo';
import { inviterStillOwner } from '../access/inviter';
import { createDeckInvitesRepo } from '../repositories/deck-invites.repo';
import { createSessionsRepo } from '../repositories/sessions.repo';
import { createMagicLinksRepo } from '../repositories/magic-links.repo';
import { createRateLimitsRepo } from '../repositories/rate-limits.repo';
import { createAssetsRepo } from '../repositories/assets.repo';
import { createLinkChecksRepo } from '../repositories/link-checks.repo';
import { createSitemapRepo } from '../repositories/sitemap.repo';
import { createItemEventsRepo } from '../repositories/item-events.repo';
import { createWaitlistRepo } from '../repositories/waitlist.repo';
import { createRemindersRepo } from '../repositories/reminders.repo';
import { createRemindersService } from './reminders.service';
import { createPendingService } from './pending.service';
import { createSavedRepo } from '../repositories/saved.repo';
import { createSavedService } from './saved.service';
import { REMINDER_DECISION_LEVELS, type ReminderDecisions } from './reminders.events';
import { createEventCardsRepo } from '../repositories/event-cards.repo';
import { createEventCardsService } from './event-cards.service';
import { EVENT_CARD_DECISION_LEVELS, type EventCardDecisions } from './event-cards.events';
import { createLogHash } from '../lib/log-hash';
import { decisionLogger } from '../lib/decision-event';
import { createSurveysService } from './surveys.service';
import { createSurveysRepo } from '../repositories/surveys.repo';
import { SURVEY_DECISION_LEVELS, type SurveyDecisions } from './surveys.events';
import type { ItemDecisions } from './items.events';
import { MEDIA_DECISION_LEVELS } from './media.events';
import type { PushSender } from '../push/push-sender';
import { createGoogleClient, type GoogleClient } from '../google/client';
import { resolvePushSender } from '../push/push-wiring';
import { createPushSubscriptionsRepo } from '../repositories/push-subscriptions.repo';
import { createPushSubscriptionsService } from './push-subscriptions.service';
import { PUSH_SUBSCRIPTION_DECISION_LEVELS, type PushSubscriptionDecisions } from './notify.events';
import { logger as rootLogger, type Logger } from '../lib/logger';
import { WAITLIST_DECISION_LEVELS, type WaitlistDecisions } from './waitlist.events';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from './auth.events';
import { DECK_INVITE_DECISION_LEVELS, type DeckInviteDecisions } from './deck-invites.events';
import { OWN_DECK_NOTE_DECISION_LEVELS, type OwnDeckNoteDecisions } from './own-deck-note.events';
import {
  ANALYTICS_CONSENT_DECISION_LEVELS,
  type AnalyticsConsentDecisions,
} from './analytics-consent.events';
import type { CurrentUser } from '../types';
import { createAnalyticsConsentService } from './analytics-consent.service';
import { createDomainsService, createDomainsTx } from './domains.service';
import { DOMAIN_DECISION_LEVELS, type DomainDecisions } from './domains.events';
import { createCloudflareClient } from '../domains/cloudflare';
import { mainHostOf } from '../middleware/host-resolve';
import { createDeckOrigin } from '../domains/deck-origin';
import { createDeckDomainsRepo } from '../repositories/deck-domains.repo';
import * as deckDomainChanges from '../repositories/deck-domain-changes.repo';
import { createPageCache } from '../public/page-cache';
import { extractPage } from '../fetch/extract-page';
import { createRecentStep } from '../access/recent-step';
import { createDecksService } from './decks.service';
import { createAdminDecksService } from './admin-decks.service';
import { DECK_DECISION_LEVELS, type DeckDecisions } from './decks.events';
import { createCategoriesService } from './categories.service';
import type { SecondStepDecisions } from './second-step.events';
import type { CategoryDecisions } from './categories.events';
import { createReactionsService } from './reactions.service';
import type { ReactionDecisions } from './reactions.events';
import { createReportsRepo } from '../repositories/reports.repo';
import { createReportsService, type ReportsService } from './reports.service';
import { REPORT_DECISION_LEVELS, type ReportDecisions } from './reports.events';
import { createPublicDeckService } from './public-deck.service';
import { createPublicPagesService } from './public-pages.service';
import { createItemsService } from './items.service';
import { createFavoritesService } from './favorites.service';
import { createAccountService } from './account.service';
import { ACCOUNT_DECISION_LEVELS, type AccountDecisions } from './account.events';
import { createAccountDeletionsRepo } from '../repositories/account-deletions.repo';
import { createExportService } from './export.service';
import { EXPORT_DECISION_LEVELS, type ExportDecisions } from './export.events';
import { createAccountExportRepo } from '../repositories/account-export.repo';
import { createEventsService } from './events.service';
import { createUsersService } from './users.service';
import { createRateLimitService } from './rate-limit.service';
import { createItemCreateLimit } from './item-create-limit';
import { rateLimitDecisions } from '../middleware/rate-limit-refused';
import { createGoogleSignInRepo } from '../repositories/google-sign-in.repo';
import { createPasswordService } from './password.service';
import { createPasswordCredentialsRepo } from '../repositories/password-credentials.repo';
import { buildSecondStepService } from './second-step-wiring';
import { createAuthService, type CallbackRepos, type CallbackTransaction } from './auth.service';
import { createMembershipsService } from './memberships.service';
import { buildShareService, type ShareWiring } from '../share/wiring';
import { analyticsHead } from '../public/analytics';
import { createItemDtoMapper, createSurveyStates } from './item-dtos';
import { createCoverReference, createMediaReferenceCheck } from './media-reference';
import { createLinkPreviewFields } from './link-preview-fields';
import { reviewTransaction } from '../review/publish-proposal';
import { createLinkChecksService, createLinkProbe } from './link-checks.service';
import {
  buildSearchServices,
  resolveEmbedder,
  resolveEmbedQueue,
  type SearchWiring,
} from './search-wiring';
import { buildIngestServices, type IngestWiring } from './ingest-wiring';
import { createImportsService } from './imports.service';
import { IMPORT_DECISION_LEVELS, type ImportDecisions } from '../imports/imports.events';
import { createWaitlistService } from './waitlist.service';
import { createMemberSummaries } from './member-summaries';
import { createInviteLinksService } from './invite-links.service';
import { createInviteLinksRepo } from '../repositories/invite-links.repo';
import { INVITE_LINK_DECISION_LEVELS, type InviteLinkDecisions } from './invite-links.events';
import { createProfileService } from './profile.service';
import { createProfileDecisions } from './profile.events';
import { createProfileRepo } from '../repositories/profile.repo';
import { buildAdminServices, type RegistrationDeps } from './admin-wiring';
import {
  buildMediaServices,
  resolveLinkCheckFetch,
  resolveLinkSnapshotQueue,
  type MediaWiring,
} from './media-wiring';

export interface ServiceDeps {
  db: Db;
  env: Env;
  mailer: Mailer;
  now?: () => Date;
  /** OG store/renderer overrides (D60); production builds them from env. */
  share?: ShareWiring;
  /** Embedder/asker/queue overrides (Phase 4); production builds them from env. */
  search?: SearchWiring;
  /** Ingest uploads/queue/enabled overrides (Phase 5); production builds them from env. */
  ingest?: IngestWiring;
  /** Link preview fetcher, image fetcher and media store overrides (Phase 6, 7). */
  media?: MediaWiring;
  /** Parent logger for decision events (D239); integration tests capture it. */
  logger?: Logger;
  /** Push sender override (037); production builds it from the VAPID env, null = push off. */
  push?: PushSender | null;
  /** 058: Google client override for tests; default is the real client when GOOGLE_CLIENT_ID/SECRET are set. */
  googleClient?: GoogleClient;
}

/** Repos and the users service bound to one transaction (Phase 3B magic-link callback). */
export function buildCallbackRepos(tx: DbTx, registration: RegistrationDeps): CallbackRepos {
  const users = createUsersRepo(tx);
  const decks = createDecksRepo(tx);
  return {
    sessions: createSessionsRepo(tx),
    magicLinks: createMagicLinksRepo(tx),
    memberships: createMembershipsRepo(tx),
    decks,
    users,
    google: createGoogleSignInRepo(tx),
    tx,
    deckInvites: createDeckInvitesRepo(tx),
    waitlist: createWaitlistRepo(tx),
    usersService: createUsersService({
      users,
      decks,
      deckInvites: createDeckInvitesRepo(tx),
      waitlist: createWaitlistRepo(tx),
      ...registration,
    }),
    acceptInvite: (v) => createInviteLinksRepo(tx).accept(tx, v),
    credentials: createPasswordCredentialsRepo(tx),
  };
}

export function buildServices({
  db,
  env,
  mailer: baseMailer,
  now = () => new Date(),
  share: shareWiring,
  search,
  ingest,
  media,
  logger = rootLogger,
  push,
  googleClient,
}: ServiceDeps) {
  const users = createUsersRepo(db);
  const decks = createDecksRepo(db);
  const categories = createCategoriesRepo(db);
  const items = createItemsRepo(db);
  const favorites = createFavoritesRepo(db);
  const reactions = createReactionsRepo(db);
  const memberships = createMembershipsRepo(db);
  const sessions = createSessionsRepo(db);
  const magicLinks = createMagicLinksRepo(db);
  const assets = createAssetsRepo(db);
  const mediaReference = createMediaReferenceCheck(assets);
  const linkChecks = createLinkChecksRepo(db);
  // D180: rendered public pages; every write that changes public content purges its deck.
  const pageCache = createPageCache();
  const purgeDeck = (deckId: string) => pageCache.purgeDeck(deckId);
  const publicDecks = createPublicDeckService({
    decks,
    categories,
    items,
    surveys: createSurveysRepo(db),
    now,
  });
  const share = buildShareService(db, env, shareWiring);

  // D239: keyed hashes for decision events (emailHash, ipHash).
  const logHash = createLogHash(env.LOG_HASH_KEY);
  // outside the recording mailer, so a dropped send is never counted as sent
  const mailer = createClosedAddressMailer(baseMailer, {
    isClosed: async (email) => !!(await users.findClosedByEmail(email)),
    logHash,
    decisions: decisionLogger<MailDecisions>('mail', {
      parent: logger,
      levels: MAIL_DECISION_LEVELS,
    }),
  });
  // D222/D241: one registration policy for every users service (request and callback tx).
  const registration: RegistrationDeps = {
    mode: env.REGISTRATION_MODE,
    logHash,
    decisions: decisionLogger<AuthDecisions & DeckInviteDecisions & OwnDeckNoteDecisions>('users', {
      parent: logger,
      levels: {
        ...AUTH_DECISION_LEVELS,
        ...DECK_INVITE_DECISION_LEVELS,
        ...OWN_DECK_NOTE_DECISION_LEVELS,
      },
    }),
  };
  const usersService = createUsersService({
    users,
    decks,
    deckInvites: createDeckInvitesRepo(db),
    waitlist: createWaitlistRepo(db),
    ...registration,
  });
  const rateLimits = createRateLimitService({ repo: createRateLimitsRepo(db), now });
  // 037 (D291–D299): reminder rules and the `reminder` DTO field on every item response.
  const remindersRepo = createRemindersRepo(db);
  const reportsRepo = createReportsRepo(db);
  // 064: built ahead of the services that close reports on removal; `getItem` is read lazily.
  const reportsService: ReportsService = createReportsService({
    db,
    repo: reportsRepo,
    deckMembers: (deckId) => remindersRepo.deckMembers(deckId),
    decks,
    memberships,
    publicDecks,
    logHash,
    getItem: (actor, id) => itemsService.get(actor, id),
    decisions: decisionLogger<ReportDecisions>('reports', {
      parent: logger,
      levels: REPORT_DECISION_LEVELS,
    }),
    now,
  });
  const reminders = createRemindersService({
    reminders: remindersRepo,
    reports: reportsService,
    limits: {
      maxDeadlineDays: env.REMINDER_MAX_DEADLINE_DAYS,
      maxShowBeforeDays: env.REMINDER_MAX_SHOW_BEFORE_DAYS,
      resolutionMax: env.REMINDER_RESOLUTION_MAX,
    },
    decisions: decisionLogger<ReminderDecisions>('reminders', {
      parent: logger,
      levels: REMINDER_DECISION_LEVELS,
    }),
    now,
  });
  // 042 (D356–D363): event rules, notice sync and the `event` DTO field.
  const eventCards = createEventCardsService({
    events: createEventCardsRepo(db),
    members: remindersRepo,
    limits: {
      notifyTimesMax: env.EVENT_NOTIFY_TIMES_MAX,
      notifyBeforeMaxDays: env.EVENT_NOTIFY_BEFORE_MAX_DAYS,
      startMaxDays: env.EVENT_START_MAX_DAYS,
      locationMax: env.EVENT_LOCATION_MAX,
      allDayNoticeHour: env.EVENT_ALLDAY_NOTICE_HOUR,
    },
    decisions: decisionLogger<EventCardDecisions>('event-cards', {
      parent: logger,
      levels: EVENT_CARD_DECISION_LEVELS,
    }),
    now,
  });
  const memberSummaries = createMemberSummaries({ users });
  const surveysRepo = createSurveysRepo(db);
  const toDtos = createItemDtoMapper({
    items,
    favorites,
    linkChecks,
    reactions,
    decks,
    summaries: memberSummaries,
    reminderStates: reminders.states,
    eventStates: eventCards.states,
    surveyStates: createSurveyStates({ repo: surveysRepo, now }),
  });
  const searchServices = buildSearchServices({
    db,
    env,
    decks,
    memberships,
    publicDecks,
    rateLimits,
    toDtos,
    wiring: search,
  });
  const ingestServices = buildIngestServices({
    logger,
    db,
    env,
    decks,
    memberships,
    items,
    reports: reportsRepo,
    users,
    summaries: memberSummaries,
    toDtos,
    embedQueue: resolveEmbedQueue(search),
    linkSnapshotQueue: resolveLinkSnapshotQueue(media),
    embedder: resolveEmbedder(env, search),
    assets,
    mediaReference,
    noticeHook: eventCards.noticeHook,
    now,
    purgeDeck,
    wiring: ingest,
  });
  const mediaServices = buildMediaServices({
    env,
    decks,
    memberships,
    rateLimits,
    assets,
    now,
    wiring: media,
  });
  const transaction: CallbackTransaction = (fn) =>
    db.transaction((tx) => fn(buildCallbackRepos(tx, registration)));
  const deckOrigin = createDeckOrigin(env, createDeckDomainsRepo(db));
  const adminServices = buildAdminServices({ db, env, mailer, now, logger });
  const recentStep = createRecentStep({
    windowHours: env.SENSITIVE_SECOND_CHECK_WINDOW,
    isAdmin: adminServices.platformAdmins.is,
    now,
  });
  const inviteLinks = createInviteLinksService({
    recentStep,
    env,
    now,
    origin: env.APP_URL ?? env.API_URL,
    deckOrigin,
    decks,
    users,
    usersService,
    memberships,
    links: createInviteLinksRepo(db),
    transaction: (fn) => db.transaction(fn),
    summaries: memberSummaries,
    decisions: decisionLogger<InviteLinkDecisions>('invite-links', {
      parent: logger,
      levels: INVITE_LINK_DECISION_LEVELS,
    }),
  });

  const waitlist = createWaitlistService({
    env,
    now,
    mailer,
    waitlist: createWaitlistRepo(db),
    transaction: (fn) => db.transaction((tx) => fn(createWaitlistRepo(tx))),
    users,
    rateLimits,
    logHash,
    decisions: decisionLogger<WaitlistDecisions>('waitlist', {
      parent: logger,
      levels: WAITLIST_DECISION_LEVELS,
    }),
  });

  const itemsService = createItemsService({
    decks,
    categories,
    items,
    transaction: reviewTransaction(db),
    favorites,
    reactions,
    summaries: memberSummaries,
    memberships,
    embedQueue: resolveEmbedQueue(search),
    mediaReference,
    coverReference: createCoverReference(assets),
    decisions: decisionLogger<ItemDecisions>('items', {
      parent: logger,
      levels: MEDIA_DECISION_LEVELS,
    }),
    links: {
      checks: linkChecks,
      checker: createLinkChecksService({
        linkChecks,
        probe: createLinkProbe({ safeFetch: resolveLinkCheckFetch(media), extract: extractPage }),
        now,
      }),
      previewFields: createLinkPreviewFields(assets),
      snapshotQueue: resolveLinkSnapshotQueue(media),
      rateLimits,
    },
    createLimit: createItemCreateLimit({
      env,
      rateLimits,
      isPlatformAdmin: adminServices.platformAdmins.is,
      decisions: rateLimitDecisions(logger),
      now,
    }),
    reminders,
    reports: reportsService,
    eventCards,
    surveys: {
      repo: surveysRepo,
      decisions: decisionLogger<SurveyDecisions>('surveys', {
        parent: logger,
        levels: SURVEY_DECISION_LEVELS,
      }),
    },
    now,
    purgeDeck,
  });

  // 062 (D602, D603): custom deck domains; the Cloudflare client is null when unconfigured (D612).
  const domainsService = createDomainsService({
    cloudflare: createCloudflareClient({ env }),
    domains: createDeckDomainsRepo(db),
    decks,
    recordedProviderIds: () => deckDomainChanges.recordedProviderIds(db),
    transaction: (fn) => db.transaction((tx) => fn(createDomainsTx(tx))),
    mainHost: mainHostOf(env),
    decisions: decisionLogger<DomainDecisions>('domain', {
      parent: logger,
      levels: DOMAIN_DECISION_LEVELS,
    }),
  });

  const decksService = createDecksService({
    recentStep,
    decks,
    categories,
    memberships,
    users,
    summaries: memberSummaries,
    isPlatformAdmin: adminServices.platformAdmins.is,
    now,
    gateDecisions: decisionLogger<SecondStepDecisions>('second-step', { parent: logger }),
    decisions: decisionLogger<DeckDecisions>('deck', {
      parent: logger,
      levels: DECK_DECISION_LEVELS,
    }),
    deleteMedia: mediaServices.media.deleteForDeck,
    purgeDeck,
    removeDomain: domainsService.removeForDeck,
    transaction: (fn) => db.transaction(fn),
    mailer,
    origin: env.APP_URL ?? env.API_URL,
    deckOrigin,
  });

  const authService = createAuthService({
    env,
    now,
    mailer,
    sessions,
    magicLinks,
    transaction,
    handoff: { decks, memberships, domains: createDeckDomainsRepo(db) },
    rateLimits,
    usersService,
    waitlist,
    googleSignIns: createGoogleSignInRepo(db),
    googleClient:
      googleClient ??
      (env.GOOGLE_CLIENT_ID ? createGoogleClient({ env, now: () => now().getTime() }) : undefined),
    deckInvites: createDeckInvitesRepo(db),
    platformAdmins: adminServices.platformAdmins,
    waitlistEntries: createWaitlistRepo(db),
    inviterStillOwner: async (inviterId, deckId) => {
      const deck = await decks.findById(deckId);
      return !!deck && inviterStillOwner({ users, memberships }, inviterId, deck);
    },
    invites: inviteLinks,
    mode: env.REGISTRATION_MODE,
    logHash,
    decisions: decisionLogger<AuthDecisions & DeckInviteDecisions>('auth', {
      parent: logger,
      levels: { ...AUTH_DECISION_LEVELS, ...DECK_INVITE_DECISION_LEVELS },
    }),
  });
  const passwordService = createPasswordService({
    env,
    users,
    credentials: createPasswordCredentialsRepo(db),
    rateLimits,
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          users: createUsersRepo(tx),
          credentials: createPasswordCredentialsRepo(tx),
          sessions: createSessionsRepo(tx),
        }),
      ),
    openSession: (userId, userAgent, repo) =>
      authService.openSession(userId, 'cookie', userAgent, repo),
    logHash,
    decisions: decisionLogger<AuthDecisions>('auth', {
      parent: logger,
      levels: AUTH_DECISION_LEVELS,
    }),
  });
  return {
    users: usersService,
    profile: createProfileService({
      usernameHoldDays: env.USERNAME_HOLD_DAYS,
      now,
      logHash,
      decisions: createProfileDecisions(logger),
      lookupRatePerHour: env.PROFILE_LOOKUP_RATE_PER_HOUR,
      updateRatePerHour: env.PROFILE_UPDATE_RATE_PER_HOUR,
      rateLimits,
      summaries: memberSummaries,
      findByUsername: (lower) => users.findByUsername(lower),
      findByEmail: (email) => users.findByEmail(email),
      activeHold: (lower, at) => createProfileRepo(db).activeHold(lower, at),
      sharesDeckWith: (a, b, deckId) => createProfileRepo(db).sharesDeckWith(a, b, deckId),
      profileById: (id) => users.profileById(id),
      assetByPublicId: (publicId) => assets.byPublicId(publicId),
      transaction: (fn) =>
        db.transaction((tx) => {
          const txUsers = createUsersRepo(tx);
          return fn({
            users: {
              profileById: (id) => txUsers.profileById(id),
              updateProfile: (id, patch) => txUsers.updateProfile(tx, id, patch),
            },
            profile: createProfileRepo(tx),
          });
        }),
    }),
    // Whether AI may process this member's shares (the worker applies the same rule).
    canSmartShare: async (user: CurrentUser) =>
      (await users.smartShareOf(user.id))?.smartShare === true ||
      adminServices.platformAdmins.is(user),
    analyticsConsent: createAnalyticsConsentService({
      users,
      now,
      decisions: decisionLogger<AnalyticsConsentDecisions>('analytics', {
        parent: logger,
        levels: ANALYTICS_CONSENT_DECISION_LEVELS,
      }),
    }),
    domains: domainsService,
    rateLimits,
    logHash,
    waitlist,
    saved: createSavedService({
      decks,
      saved: createSavedRepo(db),
      origin: env.APP_URL ?? env.API_URL,
    }),
    // 037 (D298): what is waiting on the member (the bell and /notifications).
    pending: createPendingService({
      reports: reportsRepo,
      decks,
      reminders: remindersRepo,
      events: createEventCardsRepo(db),
      now,
    }),
    // 037 (D297): push devices, test notice and the reminder-email switch.
    pushSubscriptions: createPushSubscriptionsService({
      subscriptions: createPushSubscriptionsRepo(db),
      users,
      push: resolvePushSender(env, push),
      rateLimits,
      decisions: decisionLogger<PushSubscriptionDecisions>('push', {
        parent: logger,
        levels: PUSH_SUBSCRIPTION_DECISION_LEVELS,
      }),
    }),
    ...adminServices,
    adminDecks: createAdminDecksService({
      decks,
      transaction: (fn) => db.transaction(fn),
      deckService: decksService,
      mailer,
      origin: env.APP_URL ?? env.API_URL,
      deckOrigin,
      purgeDeck,
      deleteMedia: mediaServices.media.deleteForDeck,
      decisions: decisionLogger<DeckDecisions>('deck', {
        parent: logger,
        levels: DECK_DECISION_LEVELS,
      }),
    }),
    auth: authService,
    password: passwordService,
    secondStep: buildSecondStepService({
      db,
      env,
      mailer,
      rateLimits,
      platformAdmins: adminServices.platformAdmins,
      logger,
      now,
    }),
    members: createMembershipsService({
      recentStep,
      env,
      now,
      mailer,
      deckOrigin,
      decks,
      memberships,
      magicLinks,
      users,
      deckInvites: createDeckInvitesRepo(db),
      waitlist: createWaitlistRepo(db),
      transaction: (fn) => db.transaction(fn),
      inviteDecisions: decisionLogger<DeckInviteDecisions>('deck-invite', {
        parent: logger,
        levels: DECK_INVITE_DECISION_LEVELS,
      }),
      summaries: memberSummaries,
      logHash,
      decisions: createProfileDecisions(logger),
      rateLimits,
      lookupRatePerHour: env.PROFILE_LOOKUP_RATE_PER_HOUR,
    }),
    decks: decksService,
    categories: createCategoriesService({
      recentStep,
      decks,
      categories,
      memberships,
      purgeDeck,
      decisions: decisionLogger<CategoryDecisions>('categories', { parent: logger }),
    }),
    publicDecks,
    publicPages: createPublicPagesService({
      publicDecks,
      reports: reportsService,
      decks,
      memberships,
      sitemap: createSitemapRepo(db),
      share,
      cache: pageCache,
      search: searchServices.search,
      analytics: analyticsHead(env),
    }),
    items: itemsService,
    surveys: createSurveysService({
      db,
      repo: surveysRepo,
      getItem: (actor, id) => itemsService.get(actor, id),
      decisions: decisionLogger<SurveyDecisions>('surveys', {
        parent: logger,
        levels: SURVEY_DECISION_LEVELS,
      }),
      purgeDeck,
    }),
    reports: reportsService,
    reactions: createReactionsService({
      repo: reactions,
      getItem: (actor, id) => itemsService.get(actor, id),
      decisions: decisionLogger<ReactionDecisions>('reactions', { parent: logger }),
    }),
    favorites: createFavoritesService({ decks, items, favorites, memberships }),
    export: createExportService({
      repo: createAccountExportRepo(db),
      rateLimits,
      imageUrl: share.imageUrl,
      decisions: decisionLogger<ExportDecisions>('export', {
        parent: logger,
        levels: EXPORT_DECISION_LEVELS,
      }),
      now,
    }),
    account: createAccountService({
      decks,
      memberships,
      deckService: decksService,
      platformAdmins: adminServices.platformAdmins,
      adminEmails: env.PLATFORM_ADMINS,
      sensitiveWindowHours: env.SENSITIVE_SECOND_CHECK_WINDOW,
      transaction: (fn) =>
        db.transaction((tx) =>
          fn({
            tx,
            decks: createDecksRepo(tx),
            memberships: createMembershipsRepo(tx),
            sessions: createSessionsRepo(tx),
            deletions: createAccountDeletionsRepo(tx),
          }),
        ),
      mailer,
      origin: env.APP_URL ?? env.API_URL,
      deckOrigin,
      purgeDeck,
      rateLimits,
      reopenPerIpPerHour: env.MAGIC_LINK_PER_IP_PER_HOUR,
      openSession: (userId, ua) => authService.openSession(userId, 'cookie', ua),
      decisions: decisionLogger<AccountDecisions>('account', {
        parent: logger,
        levels: ACCOUNT_DECISION_LEVELS,
      }),
      deckDecisions: decisionLogger<DeckDecisions>('deck', {
        parent: logger,
        levels: DECK_DECISION_LEVELS,
      }),
      now,
    }),
    events: createEventsService({
      decks,
      memberships,
      events: createItemEventsRepo(db),
      summaries: memberSummaries,
    }),
    inviteLinks,
    share,
    search: searchServices.search,
    ask: searchServices.ask,
    ingest: ingestServices.ingest,
    ingestTokens: ingestServices.ingestTokens,
    review: ingestServices.review,
    shares: ingestServices.shares,
    imports: createImportsService({
      decks,
      memberships,
      ingest: ingestServices.ingest,
      coverReference: createCoverReference(assets),
      mediaReference,
      dailyCap: env.INGEST_IMPORT_DAILY_CAP,
      decisions: decisionLogger<ImportDecisions>('imports', {
        parent: logger,
        levels: IMPORT_DECISION_LEVELS,
      }),
    }),
    media: mediaServices.media,
    linkPreview: mediaServices.linkPreview,
  };
}

export type Services = ReturnType<typeof buildServices>;
