import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cardReports,
  deckDomains,
  decks,
  items,
  sessions,
  type CategoryRow,
  type DeckRow,
  type ItemRow,
} from '@gobbit/db';
import { eq } from 'drizzle-orm';
import { createCategory, createDeck, createItem, openSession } from '@gobbit/db/test';
import { REPORT_VISITOR_DECK_DAILY_CAP } from '@gobbit/shared/reports';
import { DECK_SESSION_COOKIE, SESSION_COOKIE } from '../src/lib/cookies';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest, TEST_API_URL } from './helpers';

const IP_HEADER = 'x-test-client-ip';
const MAIN = new URL(TEST_API_URL).host;
const DECK_HOST = 'street.deck.test';
const capture = captureLogger();

describe('visitor report pages (064, D638)', () => {
  const ctx = setupApiTest({ env: { CLIENT_IP_HEADER: IP_HEADER }, logger: capture.logger });

  let deck: DeckRow;
  let hebrew: DeckRow;
  let domainId: string;
  let emergency: CategoryRow;
  const cards: Record<string, ItemRow> = {};

  const text = (title: string) => ({ type: 'text' as const, title, body: '', payload: {} });

  beforeAll(async () => {
    const db = ctx.t.db;
    const owner = ctx.world.owner;
    const publicDeck = async (
      slug: string,
      over: Partial<Parameters<typeof createDeck>[2]> = {},
    ) => {
      const d = await createDeck(db, owner, {
        slug,
        name: slug,
        kind: 'communal',
        isPublic: true,
        ...over,
      });
      const cat = await createCategory(db, d, { slug: 'emergency', visibility: 'public' });
      return { d, cat };
    };
    const card = async (d: DeckRow, cat: CategoryRow, title: string) =>
      createItem(db, d, { card: text(title), categoryIds: [cat.id] });

    const street = await publicDeck('report-street');
    deck = street.d;
    emergency = street.cat;
    cards.ok = await card(deck, emergency, 'Bus timetable');
    cards.archived = await card(deck, emergency, 'Archived');
    await db.update(items).set({ status: 'archived' }).where(eq(items.id, cards.archived.id));
    cards.proposed = await card(deck, emergency, 'Proposed');
    await db.update(items).set({ status: 'proposed' }).where(eq(items.id, cards.proposed.id));
    cards.deleted = await card(deck, emergency, 'Deleted');
    await db.update(items).set({ deletedAt: new Date() }).where(eq(items.id, cards.deleted.id));
    const familyOnly = await createCategory(db, deck, { slug: 'family', visibility: 'shared' });
    cards.private = await card(deck, familyOnly, 'Private');

    const closed = await publicDeck('report-closed', { kind: 'shared', isPublic: false });
    cards.closed = await card(closed.d, closed.cat, 'Closed');
    const personal = await publicDeck('report-personal', { kind: 'personal' });
    cards.personal = await card(personal.d, personal.cat, 'Personal');
    // a shared deck flagged public has card pages, but FR-002 takes reports on communal decks only
    const shared = await publicDeck('report-shared', { kind: 'shared' });
    cards.shared = await card(shared.d, shared.cat, 'Shared');

    const he = await publicDeck('report-hebrew', { name: 'הרחוב' });
    hebrew = he.d;
    await db.update(decks).set({ language: 'he' }).where(eq(decks.id, hebrew.id));
    cards.he = await card(hebrew, he.cat, 'לוח זמנים');

    const [domain] = await db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: DECK_HOST, status: 'active', providerId: 'p-report' })
      .returning();
    domainId = domain!.id;
  });

  beforeEach(async () => {
    await ctx.t.db.delete(cardReports);
    capture.lines.length = 0;
  });

  let ipSeq = 0;
  const nextIp = () => `10.9.0.${++ipSeq}`;

  const path = (itemId: string, slug = 'report-street') => `/p/${slug}/i/${itemId}/report`;

  const get = (url: string, headers: Record<string, string> = {}) =>
    ctx.app.request(url, { headers });

  const post = (
    url: string,
    fields: Record<string, string>,
    headers: Record<string, string> = {},
    host = MAIN,
  ) =>
    ctx.app.request(url, {
      method: 'POST',
      body: new URLSearchParams(fields).toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Host: host,
        Origin: `http://${host}`,
        [IP_HEADER]: nextIp(),
        ...headers,
      },
    });

  const rows = () => ctx.t.db.select().from(cardReports);

  const noStore = (res: Response) => expect(res.headers.get('cache-control')).toContain('no-store');

  it('renders the form and links it from the card page, which shows no report data', async () => {
    const page = await get(path(cards.ok!.id));
    expect(page.status).toBe(200);
    noStore(page);
    const html = await page.text();
    expect(html).toContain('Bus timetable');
    expect(html).toContain(`action="${path(cards.ok!.id)}"`);
    for (const reason of ['wrong', 'broken_link', 'inappropriate', 'other']) {
      expect(html).toContain(`value="${reason}"`);
    }
    expect(html).toContain('maxlength="500"');
    expect(html).toMatch(/<div class="hp" aria-hidden="true">.*name="website" tabindex="-1"/);
    expect(html).toContain('<meta name="robots" content="noindex">');

    await post(path(cards.ok!.id), { reason: 'other', note: 'SENTINEL-NOTE' });
    // report-street has its own host, so its card page lives there
    const card = await (await get(`/i/${cards.ok!.id}`, { Host: DECK_HOST })).text();
    expect(card).toContain(`href="/i/${cards.ok!.id}/report"`);
    expect(card).not.toContain('SENTINEL-NOTE');
  });

  it('stores a visitor report with nothing about the visitor, then thanks them', async () => {
    const res = await post(path(cards.ok!.id), { reason: 'wrong', note: ' line 1\r\nline 2 ' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${path(cards.ok!.id)}?sent=1`);
    noStore(res);

    const [row, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      deckId: deck.id,
      itemId: cards.ok!.id,
      reason: 'wrong',
      note: 'line 1\nline 2',
      fromVisitor: true,
      reporterUserId: null,
      state: 'open',
    });
    await capture.flush();
    const event = expectDecision(capture.lines, 'report.submit', { outcome: 'accepted' });
    expect(event).toMatchObject({
      channel: 'visitor',
      reportId: row!.id,
      deckId: deck.id,
      itemId: cards.ok!.id,
      reportReason: 'wrong',
      ipHash: expect.any(String),
    });
    expect(event.actorId).toBeUndefined();
    expect(JSON.stringify(capture.lines)).not.toContain('line 1');
    expect(JSON.stringify(capture.lines.filter((l) => l.event))).not.toContain('10.9.0.');

    const thanks = await get(res.headers.get('location')!);
    expect(thanks.status).toBe(200);
    noStore(thanks);
    expect(await thanks.text()).toContain('It is not shown publicly.');
  });

  it('a filled honeypot gets the thank-you redirect and stores nothing', async () => {
    const res = await post(path(cards.ok!.id), { reason: 'wrong', website: 'http://spam' });
    expect(res.status).toBe(303);
    noStore(res);
    expect(await rows()).toEqual([]);
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'dropped', reason: 'honeypot' });
  });

  it.each([
    ['no reason', { note: 'kept <b>text</b>' }, 'Choose a reason.'],
    ['other without a note', { reason: 'other', note: '  ' }, 'Add a note'],
    ['a long note', { reason: 'wrong', note: 'x'.repeat(501) }, '500 characters'],
  ])('answers 400 and keeps the input: %s', async (_name, fields, message) => {
    const res = await post(path(cards.ok!.id), fields as Record<string, string>);
    expect(res.status).toBe(400);
    noStore(res);
    const html = await res.text();
    expect(html).toContain(message);
    if (fields.note.trim()) {
      expect(html).toContain(fields.note.replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
    }
    if ('reason' in fields) expect(html).toContain(`value="${fields.reason}" required checked`);
    expect(await rows()).toEqual([]);
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'invalid' });
  });

  it('refuses the 6th submit from one address with a 429 page and Retry-After', async () => {
    const ip = { [IP_HEADER]: nextIp() };
    for (let i = 0; i < 5; i++) {
      expect((await post(path(cards.ok!.id), { reason: 'wrong' }, ip)).status).toBe(303);
    }
    const res = await post(path(cards.ok!.id), { reason: 'wrong' }, ip);
    expect(res.status).toBe(429);
    noStore(res);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await res.text()).toContain('try again later');
    expect(await rows()).toHaveLength(5);
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'per_ip' });
    expect(
      expectDecision(capture.lines, 'rate_limit.refused', { outcome: 'refused' }),
    ).toMatchObject({ bucket: 'report' });
  });

  it('refuses past the daily ceiling of the deck', async () => {
    await ctx.t.db.insert(cardReports).values(
      Array.from({ length: REPORT_VISITOR_DECK_DAILY_CAP }, () => ({
        deckId: deck.id,
        itemId: cards.ok!.id,
        reason: 'wrong' as const,
        fromVisitor: true,
      })),
    );
    const res = await post(path(cards.ok!.id), { reason: 'wrong' });
    expect(res.status).toBe(429);
    noStore(res);
    expect(await rows()).toHaveLength(REPORT_VISITOR_DECK_DAILY_CAP);
    await capture.flush();
    expectDecision(capture.lines, 'report.submit', { outcome: 'refused', reason: 'deck_ceiling' });
  });

  it.each([
    ['archived', 'report-street'],
    ['proposed', 'report-street'],
    ['deleted', 'report-street'],
    ['private', 'report-street'],
    ['closed', 'report-closed'],
    ['personal', 'report-personal'],
    ['shared', 'report-shared'],
    ['missing', 'report-street'],
  ])('404s the %s card on GET and POST', async (key, slug) => {
    const url = path(cards[key]?.id ?? '00000000-0000-4000-8000-000000000000', slug);
    for (const res of [await get(url), await post(url, { reason: 'wrong' })]) {
      expect(res.status).toBe(404);
      noStore(res);
    }
    expect(await rows()).toEqual([]);
    await capture.flush();
    const event = expectDecision(capture.lines, 'report.submit', {
      outcome: 'refused',
      reason: 'not_found',
    });
    expect(event.itemId).toBeUndefined();
  });

  it('is rendered per request, never from the page cache', async () => {
    const card = await createItem(ctx.t.db, deck, {
      card: text('Before'),
      categoryIds: [emergency.id],
    });
    expect(await (await get(path(card.id))).text()).toContain('Before');
    // direct writes skip `purgeDeck`, so a cached page would survive them
    await ctx.t.db.update(items).set({ title: 'After' }).where(eq(items.id, card.id));
    expect(await (await get(path(card.id))).text()).toContain('After');
    expect((await get(`${path(card.id)}?sent=1`)).status).toBe(200);
    await ctx.t.db.update(items).set({ status: 'archived' }).where(eq(items.id, card.id));
    expect((await get(`${path(card.id)}?sent=1`)).status).toBe(404);
  });

  it('links the form from the main-host card page', async () => {
    const res = await get(`/p/report-hebrew/i/${cards.he!.id}`);
    expect(await res.text()).toContain(`href="${path(cards.he!.id, 'report-hebrew')}"`);
  });

  it('a shared deck card page carries no report link', async () => {
    const res = await get(`/p/report-shared/i/${cards.shared!.id}`);
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain('/report"');
  });

  it('redirects a stale slug to the current one', async () => {
    const res = await get(path(cards.ok!.id, 'old-slug'));
    expect(res.status).toBe(301);
    noStore(res);
    expect(res.headers.get('location')).toBe(path(cards.ok!.id));
  });

  it('sends a signed-in member to the app, and ignores the session on POST', async () => {
    const { token } = await openSession(ctx.t.db, ctx.world.owner, { kind: 'cookie' });
    const cookie = { Cookie: `${SESSION_COOKIE}=${token}` };
    const page = await get(path(cards.ok!.id), cookie);
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe(`/i/${cards.ok!.id}`);
    noStore(page);

    for (const headers of [cookie, { Authorization: 'Bearer junk' }]) {
      expect((await post(path(cards.ok!.id), { reason: 'wrong' }, headers)).status).toBe(303);
    }
    const stored = await rows();
    expect(stored.map((r) => [r.fromVisitor, r.reporterUserId])).toEqual([
      [true, null],
      [true, null],
    ]);
    await capture.flush();
    expect(capture.lines.filter((l) => l.event === 'report.submit' && l.actorId)).toEqual([]);
  });

  it('refuses a cross-site form post (existing CSRF rule)', async () => {
    const res = await post(path(cards.ok!.id), { reason: 'wrong' }, { Origin: 'http://evil.test' });
    expect(res.status).toBe(403);
    expect(await rows()).toEqual([]);
  });

  it('renders a Hebrew deck right to left, form, error and thank-you', async () => {
    const url = path(cards.he!.id, 'report-hebrew');
    const form = await (await get(url)).text();
    const invalid = await (await post(url, {})).text();
    const thanks = await (await get(`${url}?sent=1`)).text();
    for (const html of [form, invalid, thanks]) expect(html).toContain('dir="rtl"');
    expect(form).toContain('דיווח על בעיה');
    expect(invalid).toContain('יש לבחור סיבה.');
    expect(thanks).toContain('תודה');
  });

  describe('on the deck host', () => {
    const url = () => `/i/${cards.ok!.id}/report`;
    const host = { Host: DECK_HOST };
    const stale = { Cookie: `${DECK_SESSION_COOKIE}=stale` };

    it('serves the form, the link and the post at /i/{id}/report', async () => {
      const page = await get(url(), host);
      expect(page.status).toBe(200);
      noStore(page);
      expect(await page.text()).toContain(`action="${url()}"`);

      const res = await post(url(), { reason: 'wrong' }, {}, DECK_HOST);
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe(`${url()}?sent=1`);
      expect((await rows())[0]).toMatchObject({ fromVisitor: true, reporterUserId: null });
    });

    it('takes a stale or live session cookie as a visitor', async () => {
      expect((await get(url(), { ...host, ...stale })).status).toBe(200);
      expect((await post(url(), { reason: 'wrong' }, stale, DECK_HOST)).status).toBe(303);

      const { token, session } = await openSession(ctx.t.db, ctx.world.owner, { kind: 'cookie' });
      await ctx.t.db.update(sessions).set({ domainId }).where(eq(sessions.id, session.id));
      const member = { Cookie: `${DECK_SESSION_COOKIE}=${token}` };
      const page = await get(url(), { ...host, ...member });
      expect(page.status).toBe(302);
      expect(page.headers.get('location')).toBe(`/i/${cards.ok!.id}`);
      expect((await post(url(), { reason: 'wrong' }, member, DECK_HOST)).status).toBe(303);
      expect((await rows()).map((r) => r.reporterUserId)).toEqual([null, null]);
    });

    it("404s another deck's card and refuses the main site's origin", async () => {
      const other = `/i/${cards.he!.id}/report`;
      expect((await get(other, host)).status).toBe(404);
      expect((await post(other, { reason: 'wrong' }, {}, DECK_HOST)).status).toBe(404);
      const cross = await post(url(), { reason: 'wrong' }, { Origin: TEST_API_URL }, DECK_HOST);
      expect(cross.status).toBe(403);
      expect(await rows()).toEqual([]);
    });
  });

  it('has no /i/{id}/report on the main host', async () => {
    expect((await get(`/i/${cards.ok!.id}/report`)).status).toBe(404);
  });
});
