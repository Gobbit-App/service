import { describe, expect, it, vi } from 'vitest';
import { EXPORT_PER_HOUR } from '@gobbit/shared';
import type { AccountExport } from '@gobbit/shared/account-export';
import { createExportService } from './export.service';
import type { AccountExportRepo } from '../repositories/account-export.repo';
import { HttpError } from '../errors/http-errors';

const at = new Date('2026-12-06T10:00:00.000Z');
const user = {
  id: 'u1',
  accountId: 'a1',
  email: 'me@example.com',
  displayName: 'Me',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};
const deck = {
  id: 'd1',
  name: 'Home',
  kind: 'shared' as const,
  role: 'owner' as const,
  joinedAt: at,
};
const card = {
  id: 'i1',
  deckId: 'd1',
  type: 'media',
  status: 'proposed',
  title: 'Photo',
  body: '',
  payload: { images: [{ publicId: 'gobbit/x', width: 10, height: 10 }] },
  cover: { publicId: 'gobbit/cover' },
  sourceUrl: null,
  sourceKind: null,
  createdAt: at,
  updatedAt: at,
  favorite: false,
};

function setup(over: Record<string, unknown> = {}, allowed = true) {
  const repo = {
    profile: async () => ({
      email: user.email,
      username: 'me',
      firstName: null,
      lastName: null,
      location: null,
      avatar: { publicId: 'gobbit/avatar' },
      createdAt: at,
      registeredVia: 'waitlist_invite',
      reminderEmails: true,
      analyticsConsent: 'allowed',
      consentHistory: [],
    }),
    decks: async () => [deck],
    cards: async () => [card],
    cardCategories: async () => [{ itemId: 'i1', name: 'General' }],
    personalDeckCategories: async () => [],
    favoritesOnOthers: async () => [{ deckId: 'd1', title: 'Bins', secret: 'x' }],
    reactions: async () => [{ deckId: 'd1', title: 'Bins', kind: 'like', secret: 'x' }],
    eventMutes: async () => [],
    surveyAnswers: async () => [],
    sharesSent: async () => [],
    invitesSent: async () => [
      {
        deck: 'Home',
        role: 'reader',
        at,
        expiresAt: null,
        convertedAt: null,
        cancelledAt: null,
        email: 'b@example.com',
      },
    ],
    searches: async () => [],
    reportsMade: async () => [],
    sessions: async () => [
      {
        createdAt: at,
        lastSeenAt: at,
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:1) Firefox/120.0',
      },
    ],
    pushSubscriptions: async () => [{ createdAt: at, endpoint: 'https://push.example/abc' }],
    ingestTokens: async () => [{ label: 'phone', createdAt: at, lastUsedAt: null, hash: 'h' }],
    googleIdentity: async () => ({ linkedAt: at, sub: 'google-sub-123' }),
    passwordCredential: async () => ({ setAt: at, changedAt: at, passwordHash: '$argon2id$x' }),
    secondStep: async () => ({
      authenticatorApp: { createdAt: at, confirmedAt: null, lastUsedAt: null },
      passkeys: [],
      recoveryCodes: [],
      rememberedDevices: [],
    }),
    ...over,
  } as unknown as AccountExportRepo;
  const record = vi.fn();
  const check = vi.fn(async () => ({ allowed, retryAfterSeconds: 90 }));
  const svc = createExportService({
    repo,
    rateLimits: { check } as never,
    imageUrl: (id, t) => `https://img.test/${t}/${id}`,
    decisions: { record } as never,
    now: () => at,
  });
  return { svc, record, check };
}

const built = async (svc: ReturnType<typeof setup>['svc']) =>
  JSON.parse(await svc.build(user, 'req1')) as AccountExport;

describe('createExportService.build', () => {
  it('turns image, cover and avatar publicIds into delivery URLs', async () => {
    const { svc } = setup();
    const doc = await built(svc);
    const c = doc.decks[0]!.cards[0]!;
    const images = (c.payload as { images: Record<string, unknown>[] }).images;
    expect(images[0]).toMatchObject({ url: expect.stringContaining('https://img.test/') });
    expect(images[0]).not.toHaveProperty('publicId');
    expect(c.coverUrl).toContain('gobbit/cover');
    expect(doc.profile.avatarUrl).toContain('gobbit/avatar');
  });

  it('carries only the title for favorites on other people cards', async () => {
    const doc = await built(setup().svc);
    expect(doc.favorites).toEqual([{ deck: 'Home', title: 'Bins' }]);
  });

  it('carries only deck, title and kind for reactions', async () => {
    const doc = await built(setup().svc);
    expect(doc.reactions).toEqual([{ deck: 'Home', title: 'Bins', kind: 'like' }]);
  });

  it('keeps invites free of any address', async () => {
    const doc = await built(setup().svc);
    expect(doc.invitesSent).toEqual([
      { deck: 'Home', role: 'reader', state: 'pending', at: at.toISOString() },
    ]);
    expect(JSON.stringify(doc)).not.toContain('b@example.com');
  });

  it('lists devices by description and drops the google subject, push endpoint and token hash', async () => {
    const doc = await built(setup().svc);
    expect(doc.devices.sessions[0]!.browser).toBe('Firefox on Linux');
    expect(doc.devices.googleSignIn).toEqual({ linked: true, linkedAt: at.toISOString() });
    expect(doc.devices.password).toEqual({ setAt: at.toISOString(), changedAt: at.toISOString() });
    const body = JSON.stringify(doc);
    for (const leak of ['google-sub-123', 'push.example', 'Mozilla', '"hash"', 'argon2'])
      expect(body).not.toContain(leak);
  });

  it('marks proposals with status proposed', async () => {
    const doc = await built(setup().svc);
    expect(doc.decks[0]!.cards[0]!.status).toBe('proposed');
  });

  it('records a served event with card count and bytes', async () => {
    const { svc, record, check } = setup();
    const doc = await built(svc);
    expect(check).toHaveBeenCalledWith(expect.stringContaining('u1'), EXPORT_PER_HOUR);
    expect(record).toHaveBeenCalledWith('me.export', {
      outcome: 'served',
      requestId: 'req1',
      userId: 'u1',
      cardCount: 1,
      bytes: Buffer.byteLength(JSON.stringify(doc)),
    });
  });

  it('refuses over the hourly limit with 429, Retry-After and a limited event, reading nothing', async () => {
    const profile = vi.fn();
    const { svc, record } = setup({ profile }, false);
    const err = await svc.build(user, 'req2').catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(429);
    expect(err.headers['Retry-After']).toBe('90');
    expect(profile).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith('me.export', {
      outcome: 'limited',
      requestId: 'req2',
      userId: 'u1',
    });
  });
});
