import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  test as base,
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import type { PlaywrightWorkerArgs } from '@playwright/test';
import { extractCallbackLink, latestMessage, waitForCallbackLink } from '../lib/mailbox';
import { setUpApp } from '../lib/second-step';
import { COMMUNAL_ADMIN_EMAILS, EMAIL_DOMAIN } from '../lib/stack-config';
import { stack } from '../lib/stack';

type Playwright = PlaywrightWorkerArgs['playwright'];

export interface Identity {
  email: string;
  userId: string;
  /** Cookie session, own cookie jar. */
  api: APIRequestContext;
  /** Own browser context carrying the same session. */
  context: BrowserContext;
  /** A new page in `context`. */
  page(): Promise<Page>;
  /** Set once the person has an authenticator app (072). */
  secondStep?: SecondStep;
}

export type SecondStep = Awaited<ReturnType<typeof setUpApp>>;

/** By address, so a later sign-in of the same person can pass. Admins are not here: see global-setup.ts. */
const secondSteps = new Map<string, SecondStep>();

/**
 * 072: owners and maintainers of a shared or communal deck need a method, or they act as editors.
 * Sets up the app over `api`, whose session (and any copy of its cookie) then counts as passed.
 */
export async function addSecondStep(identity: {
  email: string;
  api: APIRequestContext;
}): Promise<SecondStep> {
  const secondStep = await setUpApp(identity.api);
  secondSteps.set(identity.email, secondStep);
  return secondStep;
}

/** A recovery code of `email`: single use, and no 30 s step to wait for. */
function recoveryCodeOf(email: string): string {
  const code = secondSteps.get(email)?.recoveryCodes.pop();
  expect(code, `a recovery code left for ${email}`).toBeDefined();
  return code!;
}

/** Passes the `/second-step` screen that a UI sign-in of `email` landed on. */
export async function passSecondStep(page: Page, email: string): Promise<void> {
  await expect(page).toHaveURL(/\/second-step/);
  await page.getByLabel('Code from your app or a recovery code').fill(recoveryCodeOf(email));
  await page.getByRole('button', { name: 'Continue' }).click();
}

/** The passed session of a platform admin, saved by global-setup.ts for every worker. */
export const adminStatePath = (email: string): string =>
  fileURLToPath(new URL(`../.stack/admin-${email}.json`, import.meta.url));

export const adminApiContext = (
  playwright: Pick<Playwright, 'request'>,
  email: string,
): Promise<APIRequestContext> =>
  playwright.request.newContext({
    baseURL: `${stack.apiUrl}/`,
    extraHTTPHeaders: { Origin: stack.webUrl },
    storageState: adminStatePath(email),
  });

/** A request context on the API; writes carry the web origin (the CSRF middleware, D32). */
export const newApiContext = (
  playwright: Pick<Playwright, 'request'>,
): Promise<APIRequestContext> =>
  playwright.request.newContext({
    baseURL: `${stack.apiUrl}/`,
    extraHTTPHeaders: { Origin: stack.webUrl },
  });

/**
 * Signs `email` in through the real magic link (mail read from the mailbox); returns the signed-in jar,
 * past the second step for someone set up with `addSecondStep`. Admins use `adminApiContext`.
 */
export async function signInByMagicLink(
  playwright: Pick<Playwright, 'request'>,
  email: string,
): Promise<{ api: APIRequestContext; userId: string }> {
  const api = await newApiContext(playwright);
  try {
    const req = await api.post('auth/magic-link', { data: { email } });
    expect(req.status(), `magic link for ${email}`).toBe(200);
    const link = await waitForCallbackLink(stack.mailboxUrl, email);
    // The cookie is set on the 303; the redirect target (the web app) is not needed.
    const cb = await api.get(link, { maxRedirects: 0 });
    expect(cb.status(), 'magic link callback').toBe(303);
    if (secondSteps.has(email)) {
      const passed = await api.post('auth/second-step', { data: { code: recoveryCodeOf(email) } });
      expect(passed.status(), 'second step after sign-in').toBe(204);
    }
    const me = await api.get('me');
    expect(me.status(), 'GET /me after sign-in').toBe(200);
    const { user } = (await me.json()) as { user: { id: string } };
    return { api, userId: user.id };
  } catch (err) {
    await api.dispose();
    throw err;
  }
}

/** `unanswered` keeps the first-visit analytics wall ("Help improve Gobbit?"); the default answers No thanks. */
export interface IdentityOptions {
  consent?: 'unanswered';
  /** Sets up an authenticator app (072). Off by default, except for the `user` fixture. */
  secondStep?: boolean;
}

/** Answers the analytics question as the settings toggle would (PUT /me/analytics-consent), so the wall never shows. */
async function declineAnalytics(api: APIRequestContext, opts?: IdentityOptions): Promise<void> {
  if (opts?.consent === 'unanswered') return;
  const res = await api.put('me/analytics-consent', {
    data: { value: 'declined', source: 'settings' },
  });
  expect(res.status(), 'record analytics answer').toBe(200);
}

/** A fresh `<tag>-<8 random>@example.test` user, signed in with its own API and browser contexts. */
export async function createIdentity(
  playwright: Playwright,
  browser: Browser,
  tag = 'user',
  opts?: IdentityOptions,
): Promise<Identity> {
  const email = `${tag}-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const { api, userId } = await signInByMagicLink(playwright, email);
  await declineAnalytics(api, opts);
  const secondStep = opts?.secondStep ? await addSecondStep({ email, api }) : undefined;
  const context = await browser.newContext({
    baseURL: stack.webUrl,
    storageState: await api.storageState(),
  });
  return { email, userId, api, context, page: () => context.newPage(), secondStep };
}

export interface SmokeDeck {
  id: string;
  slug: string;
}

export const SMOKE_CATEGORY = { name: 'Smoke chips', slug: 'smoke-chips' } as const;

/**
 * One card of each type (D62), small enough for any payload budget. No image card: an image must
 * reference an asset recorded for its deck (D160); editor.spec.ts covers the image journey.
 */
function cardsFor(categoryId: string): Record<string, unknown>[] {
  return [
    { type: 'text', title: 'Smoke text', body: '**Bold** text with a [link](https://example.com)' },
    {
      type: 'link',
      title: 'Smoke link',
      body: 'A link without a preview image',
      payload: { url: 'https://example.com/a-very-long-path/that-should-wrap-on-small-screens' },
    },
    {
      type: 'table',
      title: 'Smoke table',
      categoryIds: [categoryId],
      payload: {
        columns: ['Day', 'Breakfast', 'Lunch', 'Dinner', 'Notes'],
        rows: [
          ['Monday', 'Porridge with fruit', 'Falafel and hummus', 'Fish with rice', 'Shopping'],
          ['Tuesday', 'Omelette', 'Lentil soup', 'Roast chicken', 'Swimming lessons'],
        ],
      },
    },
    {
      type: 'calc',
      title: 'Smoke calc',
      payload: {
        fields: [
          { key: 'servings', label: 'Servings', default: 4 },
          { key: 'grams', label: 'Grams per serving', unit: 'g', default: 100 },
        ],
        expression: 'servings * grams',
        resultLabel: 'Total grams',
      },
    },
  ];
}

export interface WebDeck extends SmokeDeck {
  items: { id: string; type: string; title: string }[];
}

/** Invitable roles (`memberRoles` in @gobbit/shared minus the owner, which is never invited). */
export type InviteRole = 'maintainer' | 'editor' | 'reader';

/**
 * A new address invited by `owner` with `role` (POST /decks/{id}/invites). The invitee follows the
 * invite mail's `/auth/callback` link in its own cookie jar, which signs it in and accepts the invite.
 * A maintainer also sets up the second step unless `secondStep` is false.
 */
export async function createMember(
  playwright: Playwright,
  browser: Browser,
  owner: APIRequestContext,
  deck: { id: string },
  role: InviteRole,
  secondStep = true,
): Promise<Identity> {
  const email = `${role}-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const invite = await owner.post(`decks/${deck.id}/invites`, { data: { email, role } });
  expect(invite.status(), `invite ${email} as ${role}`).toBe(201);
  const api = await newApiContext(playwright);
  try {
    const link = await waitForCallbackLink(stack.mailboxUrl, email);
    const cb = await api.get(link, { maxRedirects: 0 });
    expect(cb.status(), 'invite link callback').toBe(303);
    const me = await api.get('me');
    expect(me.status(), 'GET /me after accepting the invite').toBe(200);
    await declineAnalytics(api);
    const welcome = await api.delete(`decks/${deck.id}/welcome`);
    expect(welcome.status(), 'dismiss the deck welcome').toBe(204);
    const { user } = (await me.json()) as { user: { id: string } };
    const identity = { email, userId: user.id, api };
    const step = secondStep && role === 'maintainer' ? await addSecondStep(identity) : undefined;
    const context = await browser.newContext({
      baseURL: stack.webUrl,
      storageState: await api.storageState(),
    });
    return { ...identity, context, page: () => context.newPage(), secondStep: step };
  } catch (err) {
    await api.dispose();
    throw err;
  }
}

/** A communal deck made by a platform admin (nobody else can), with `user` as its co-owner. */
async function createCommunalDeck(
  playwright: Playwright,
  adminEmail: string,
  user: Identity,
): Promise<SmokeDeck> {
  const slug = `smoke-com-${randomUUID().slice(0, 8)}`;
  // The newest mail may be the second-step one, with no link to skip.
  const last = await latestMessage(stack.mailboxUrl, user.email);
  const seen = last && (extractCallbackLink(last.Text) ?? extractCallbackLink(last.HTML));
  // signed in and past the second step in global-setup.ts: a co-owner invite needs it
  const admin = await adminApiContext(playwright, adminEmail);
  const invitee = await newApiContext(playwright);
  try {
    const res = await admin.post('decks', { data: { name: slug, slug, kind: 'communal' } });
    expect(res.status(), 'create communal deck').toBe(201);
    const { id } = (await res.json()) as { id: string };
    const invite = await admin.post(`decks/${id}/invites`, {
      data: { email: user.email, role: 'owner' },
    });
    expect(invite.status(), 'invite the co-owner').toBe(201);
    const link = await waitForCallbackLink(stack.mailboxUrl, user.email, {
      skip: seen ? [seen] : [],
    });
    const cb = await invitee.get(link, { maxRedirects: 0 });
    expect(cb.status(), 'invite link callback').toBe(303);
    const welcome = await user.api.delete(`decks/${id}/welcome`);
    expect(welcome.status(), 'dismiss the deck welcome').toBe(204);
    return { id, slug };
  } finally {
    await invitee.dispose();
    await admin.dispose();
  }
}

async function close(identity: Identity): Promise<void> {
  await identity.context.close();
  await identity.api.dispose();
}

export const test = base.extend<{
  /** Whether `user` and maintainer members get a second step; `test.use({ secondStep: false })`. */
  secondStep: boolean;
  user: Identity;
  api: APIRequestContext;
  anon: APIRequestContext;
  newUser: (tag?: string, opts?: IdentityOptions) => Promise<Identity>;
  member: (deck: { id: string }, role: InviteRole) => Promise<Identity>;
  smokeDeck: SmokeDeck;
  communalDeck: SmokeDeck;
  webDeck: WebDeck;
}>({
  secondStep: [true, { option: true }],
  user: async ({ playwright, browser, secondStep }, use) => {
    const identity = await createIdentity(playwright, browser, 'user', { secondStep });
    await use(identity);
    await close(identity);
  },
  api: async ({ user }, use) => {
    await use(user.api);
  },
  anon: async ({ playwright }, use) => {
    const ctx = await playwright.request.newContext({ baseURL: `${stack.apiUrl}/` });
    await use(ctx);
    await ctx.dispose();
  },
  // The browser context of `user`, so `page` acts as the owner.
  context: async ({ user }, use) => {
    await use(user.context);
  },
  // No cleanup: the stack is thrown away.
  smokeDeck: async ({ api }, use) => {
    const slug = `smoke-${randomUUID().slice(0, 8)}`;
    const res = await api.post('decks', { data: { name: `Smoke ${slug}`, slug, kind: 'shared' } });
    expect(res.status(), `create ${slug}`).toBe(201);
    const deck = (await res.json()) as SmokeDeck;
    await use({ id: deck.id, slug: deck.slug });
  },
  communalDeck: async ({ playwright, user }, use, { parallelIndex }) => {
    const admin = COMMUNAL_ADMIN_EMAILS[parallelIndex % COMMUNAL_ADMIN_EMAILS.length]!;
    await use(await createCommunalDeck(playwright, admin, user));
  },
  webDeck: async ({ api, smokeDeck }, use) => {
    const cat = await api.post(`decks/${smokeDeck.id}/categories`, { data: SMOKE_CATEGORY });
    expect(cat.status(), 'create smoke category').toBe(201);
    const { id: categoryId } = (await cat.json()) as { id: string };
    const items: WebDeck['items'] = [];
    for (const card of cardsFor(categoryId)) {
      const res = await api.post(`decks/${smokeDeck.slug}/items`, { data: card });
      expect(res.status(), `create ${String(card.type)} card`).toBe(201);
      const item = (await res.json()) as { id: string; type: string; title: string };
      items.push({ id: item.id, type: item.type, title: item.title });
    }
    await use({ ...smokeDeck, items });
  },
  member: async ({ playwright, browser, api, secondStep }, use) => {
    const made: Identity[] = [];
    await use(async (deck, role) => {
      const identity = await createMember(playwright, browser, api, deck, role, secondStep);
      made.push(identity);
      return identity;
    });
    await Promise.all(made.map(close));
  },
  newUser: async ({ playwright, browser }, use) => {
    const made: Identity[] = [];
    await use(async (tag, opts) => {
      const identity = await createIdentity(playwright, browser, tag, opts);
      made.push(identity);
      return identity;
    });
    await Promise.all(made.map(close));
  },
});

export { expect };
