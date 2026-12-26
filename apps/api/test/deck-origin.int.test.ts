import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { categories, deckDomains, decks, type DeckRow } from '@gobbit/db';
import { createDeck, openSession } from '@gobbit/db/test';
import { buildNotifyService } from '../src/push/push-wiring';
import { MemoryOgStore } from '../src/share/og-store';
import { FAMILY_ID, fixtureId, json, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const HOST = 'origin.deck.test';
const ITEM = fixtureId('family/food/recipe-scaling');

/** 062 FR-014/SC-005: links name the deck's own host only while its domain is active. */
describe('deck origin (062)', () => {
  const ctx = setupApiTest({
    env: { APP_URL },
    share: {
      ogStore: new MemoryOgStore('test-cloud'),
      ogRenderer: async () => new Uint8Array([1]),
    },
  });
  let deck: DeckRow;
  let domainId: string;

  const setStatus = (status: 'pending' | 'active' | 'failed') =>
    ctx.t.db.update(deckDomains).set({ status }).where(eq(deckDomains.id, domainId));

  beforeAll(async () => {
    await ctx.t.db.update(decks).set({ isPublic: true }).where(eq(decks.id, FAMILY_ID));
    await ctx.t.db
      .update(categories)
      .set({ visibility: 'public' })
      .where(and(eq(categories.deckId, FAMILY_ID), eq(categories.slug, 'food')));
    await ctx.sessionFor(ctx.world.owner);
    [deck] = await ctx.t.db.select().from(decks).where(eq(decks.id, FAMILY_ID));
    const [d] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: FAMILY_ID, hostname: HOST, status: 'pending', providerId: 'p-origin' })
      .returning({ id: deckDomains.id });
    domainId = d!.id;
  });

  const shareTarget = async () =>
    (await ctx.app.request(`/s/${ITEM}`, { headers: ctx.anon() })).headers.get('Location');

  const inviteLinkUrl = async (slug: string, headers = ctx.as()) => {
    const res = await ctx.app.request(`/decks/${slug}/invite-links`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { url: string }).url;
  };

  const inviteMailLink = async (slug: string, email: string, headers = ctx.as()) => {
    ctx.mailer.clear();
    const res = await ctx.app.request(`/decks/${slug}/invites`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect([200, 201]).toContain(res.status);
    return /https?:\/\/\S+\/auth\/callback\?token=[\w-]+/.exec(ctx.mailer.sent.at(-1)!.text)![0];
  };

  /** The mail of a reminder that falls due while the domain has `status`. */
  const reminderMail = async (status: 'pending' | 'active' | 'failed') => {
    await setStatus('pending'); // the main host refuses an active domain's deck, so create first
    const title = `Reminder while ${status}`;
    const res = await ctx.app.request(`/decks/${deck.slug}/items`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({
        type: 'reminder',
        title,
        payload: {
          deadline: new Date(Date.now() + 86_400_000).toISOString(),
          showBefore: { amount: 1, unit: 'hours' },
          dismiss: { mode: 'me', userIds: [] },
          timeZone: 'Europe/London',
        },
      }),
    });
    expect(res.status).toBe(201);
    const { id } = (await json(res)) as { id: string };
    await ctx.t.db.execute(
      sql`update reminders set deadline = date_trunc('milliseconds', now() - interval '5 minutes') where item_id = ${id}`,
    );
    await setStatus(status);
    ctx.mailer.clear();
    await buildNotifyService({ db: ctx.t.db, env: ctx.env, mailer: ctx.mailer }).tick('job-1');
    const mail = ctx.mailer.sent.find((m) => m.subject.includes(title));
    return { id, text: mail?.text };
  };

  it.each([
    ['pending', APP_URL],
    ['failed', APP_URL],
    ['active', `http://${HOST}`],
  ] as const)(
    'a reminder mail for a deck whose domain is %s links the card on %s',
    async (status, origin) => {
      const { id, text } = await reminderMail(status);
      expect(text).toContain(`${origin}/i/${id}`);
      expect(text).toContain(`${APP_URL}/settings`);
    },
  );

  it.each(['pending', 'failed'] as const)('a %s domain keeps the main origin', async (status) => {
    await setStatus(status);
    expect(await shareTarget()).toBe(`${APP_URL}/p/${deck.slug}/i/${ITEM}`);
    expect(await inviteLinkUrl(deck.slug)).toMatch(new RegExp(`^${APP_URL}/s/invite`));
    expect(await inviteMailLink(deck.slug, `${status}@example.test`)).toMatch(
      /^http:\/\/api\.test\/auth\/callback/,
    );
  });

  it('an active domain names its host in share redirects, invite links and invite mails', async () => {
    await setStatus('active');
    // main-domain deck actions are refused once active, so act on the deck host
    const { token } = await openSession(ctx.t.db, ctx.world.owner, { kind: 'bearer', domainId });
    const onHost = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      host: HOST,
    };
    expect(await shareTarget()).toContain(`http://${HOST}/`);
    expect(await inviteLinkUrl(deck.slug, onHost)).toMatch(new RegExp(`^http://${HOST}/s/invite`));
    expect(await inviteMailLink(deck.slug, 'active@example.test', onHost)).toMatch(
      new RegExp(`^http://${HOST}/api/auth/callback`),
    );
  });

  it('an unrelated deck keeps the main origin', async () => {
    const other = await createDeck(ctx.t.db, ctx.world.owner);
    expect(await inviteLinkUrl(other.id)).toMatch(new RegExp(`^${APP_URL}/s/invite`));
  });
});
