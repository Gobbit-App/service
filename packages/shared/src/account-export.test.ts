import { describe, expect, it } from 'vitest';
import { accountExportSchema } from './account-export';

const at = '2026-12-06T10:00:00.000Z';

const example = () => ({
  format: 'gobbit-account-export',
  version: 1,
  exportedAt: at,
  profile: {
    email: 'me@example.com',
    username: 'me',
    firstName: 'Mo',
    lastName: null,
    location: null,
    avatarUrl: null,
    createdAt: at,
    registeredVia: 'waitlist_invite',
    settings: { reminderEmails: true },
    analyticsConsent: { state: 'allowed', history: [{ state: 'allowed', at }] },
  },
  decks: [
    {
      name: 'Home',
      kind: 'personal',
      role: 'owner',
      joinedAt: at,
      categories: [{ name: 'General' }],
      cards: [
        {
          type: 'text',
          title: 'Wifi',
          body: 'Password on the fridge',
          payload: {},
          coverUrl: null,
          categories: ['General'],
          sources: [{ label: 'Note', url: 'https://example.com' }],
          status: 'published',
          favorite: true,
          createdAt: at,
          updatedAt: at,
        },
      ],
    },
  ],
  favorites: [{ deck: 'Home', title: 'Bins' }],
  reactions: [{ deck: 'Home', title: 'Bins', kind: 'like' }],
  surveyAnswers: [{ deck: 'Home', survey: 'Lunch', answer: 'Pizza', at }],
  sharesSent: [{ channel: 'paste', deck: 'Home', at, status: 'done' }],
  eventMutes: [{ deck: 'Home', card: 'Party', at }],
  invitesSent: [{ deck: 'Home', role: 'reader', state: 'pending', at }],
  reportsMade: [
    {
      itemId: '00000000-0000-4000-8000-000000000001',
      deckSlug: 'home',
      reason: 'wrong',
      note: null,
      state: 'open',
      createdAt: at,
      closedAt: null,
    },
  ],
  searches: [{ query: 'wifi', at }],
  secondStep: {
    authenticatorApp: { createdAt: at, confirmedAt: at, lastUsedAt: null },
    passkeys: [{ createdAt: at, lastUsedAt: null }],
    recoveryCodes: [{ createdAt: at, usedAt: null }],
    rememberedDevices: [{ passedAt: at, expiresAt: at }],
  },
  devices: {
    sessions: [{ createdAt: at, lastSeenAt: at, browser: 'Firefox' }],
    pushSubscriptions: [{ createdAt: at }],
    shareTokens: [{ label: 'phone', createdAt: at, lastUsedAt: null }],
    googleSignIn: { linked: true, linkedAt: at },
    password: { setAt: at, changedAt: at },
  },
});

describe('accountExportSchema', () => {
  it('accepts the export-format example', () => {
    expect(accountExportSchema.safeParse(example()).success).toBe(true);
  });

  it('strips keys the format does not list', () => {
    const data: any = example();
    data.decks[0].cards[0].creator = { name: 'X' };
    data.profile.email = 'me@example.com';
    data.invitesSent[0].email = 'other@example.com';
    data.devices.shareTokens[0].tokenHash = 'abc';
    data.devices.sessions[0].tokenHash = 'abc';
    const out: any = accountExportSchema.parse(data);
    expect(out.decks[0].cards[0]).not.toHaveProperty('creator');
    expect(out.invitesSent[0]).not.toHaveProperty('email');
    expect(out.devices.shareTokens[0]).not.toHaveProperty('tokenHash');
    expect(out.devices.sessions[0]).not.toHaveProperty('tokenHash');
  });

  it.each(['format', 'version'])('refuses a missing %s', (key) => {
    const data: any = example();
    delete data[key];
    expect(accountExportSchema.safeParse(data).success).toBe(false);
  });
});
