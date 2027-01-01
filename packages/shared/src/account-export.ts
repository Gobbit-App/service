import { z } from 'zod';
import { deckKinds, itemStatuses, itemTypes, memberRoles } from './enums';
import { reactionKindSchema } from './reactions';
import { reportsMadeEntrySchema } from './reports';

const at = z.string();
const nullableString = z.string().nullable();

const card = z.object({
  type: z.enum(itemTypes),
  title: z.string(),
  body: z.string(),
  payload: z.record(z.string(), z.unknown()),
  coverUrl: nullableString,
  categories: z.array(z.string()),
  sources: z.array(z.object({ label: z.string(), url: z.string() })),
  status: z.enum(itemStatuses),
  favorite: z.boolean(),
  createdAt: at,
  updatedAt: at,
});

const deck = z.object({
  name: z.string(),
  kind: z.enum(deckKinds),
  role: z.enum(memberRoles),
  joinedAt: at,
  categories: z.array(z.object({ name: z.string() })),
  cards: z.array(card),
});

// 072: dates only, never a key, a hash or a credential id (FR-028)
const secondStep = z.object({
  authenticatorApp: z
    .object({ createdAt: at, confirmedAt: nullableString, lastUsedAt: nullableString })
    .nullable(),
  passkeys: z.array(z.object({ createdAt: at, lastUsedAt: nullableString })),
  recoveryCodes: z.array(z.object({ createdAt: at, usedAt: nullableString })),
  rememberedDevices: z.array(z.object({ passedAt: at, expiresAt: at })),
});

export const accountExportSchema = z.object({
  format: z.literal('gobbit-account-export'),
  version: z.literal(1),
  exportedAt: at,
  profile: z.object({
    email: z.string(),
    username: nullableString,
    firstName: nullableString,
    lastName: nullableString,
    location: nullableString,
    avatarUrl: nullableString,
    createdAt: at,
    registeredVia: z.string().nullable(),
    settings: z.object({ reminderEmails: z.boolean() }),
    analyticsConsent: z.object({
      state: z.enum(['allowed', 'declined']).nullable(),
      history: z.array(z.object({ state: z.string(), at })),
    }),
  }),
  decks: z.array(deck),
  favorites: z.array(z.object({ deck: z.string(), title: z.string() })),
  reactions: z.array(z.object({ deck: z.string(), title: z.string(), kind: reactionKindSchema })),
  surveyAnswers: z.array(
    z.object({ deck: z.string(), survey: z.string(), answer: z.string(), at }),
  ),
  sharesSent: z.array(z.object({ channel: z.string(), deck: z.string(), at, status: z.string() })),
  eventMutes: z.array(z.object({ deck: z.string(), card: z.string(), at })),
  invitesSent: z.array(z.object({ deck: z.string(), role: z.string(), state: z.string(), at })),
  reportsMade: z.array(reportsMadeEntrySchema),
  searches: z.array(z.object({ query: z.string(), at })),
  secondStep,
  devices: z.object({
    sessions: z.array(z.object({ createdAt: at, lastSeenAt: at, browser: z.string() })),
    pushSubscriptions: z.array(z.object({ createdAt: at })),
    shareTokens: z.array(
      z.object({ label: z.string(), createdAt: at, lastUsedAt: nullableString }),
    ),
    googleSignIn: z.object({ linked: z.literal(true), linkedAt: at }).nullable(),
    // 065: that a password exists, never the hash (D658)
    password: z.object({ setAt: at, changedAt: at }).nullable(),
  }),
});

export type AccountExport = z.infer<typeof accountExportSchema>;
