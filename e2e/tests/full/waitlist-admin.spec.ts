import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { expect, signInByMagicLink, test as base } from '../../fixtures/identity';
import { webUrl, stack } from '../../lib/stack';
import { latestMessage, waitForCallbackLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN, WAITLIST_ADMIN_EMAIL } from '../../lib/stack-config';

/** A page signed in as the stack's platform admin (`WAITLIST_ADMIN_EMAIL`, same magic-link flow as any user). */
const test = base.extend<{ adminPage: Page }>({
  adminPage: async ({ playwright, browser }, use) => {
    const { api } = await signInByMagicLink(playwright, WAITLIST_ADMIN_EMAIL);
    // The overlay sets ANALYTICS_SITE_ID, so an unanswered member sees the consent wall.
    const consent = await api.put('me/analytics-consent', {
      data: { value: 'declined', source: 'settings' },
    });
    expect(consent.status()).toBe(200);
    const context = await browser.newContext({
      baseURL: stack.webUrl,
      storageState: await api.storageState(),
    });
    await use(await context.newPage());
    await context.close();
    await api.dispose();
  },
});

/**
 * 032 (`@full`): the admin screen as the stack's `PLATFORM_ADMINS` user.
 * e2e can read neither the confirm nor the invite email, so the journey joins through the
 * public form (a pending entry), finds it under Pending and removes it after the confirm step;
 * invite → first sign-in → personal deck with `general` is covered by `admin-waitlist.int.test.ts`
 * (see specs/032-waitlist-admin/implementation-notes.md).
 */
test('a platform admin finds a new entry under Pending and removes it @full', async ({
  adminPage: page,
  anon,
}) => {
  const email = `waitlist-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const join = await anon.post('waitlist', { data: { email, kind: 'family', note: 'e2e' } });
  expect(join.status(), 'join').toBe(202);

  await page.goto(webUrl('/settings'));
  await page.getByRole('link', { name: 'Waitlist' }).click();
  await expect(page).toHaveURL(/\/admin\/waitlist$/);
  await expect(page.getByRole('button', { name: /^Confirmed/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: /^Pending/ }).click();
  await page.getByLabel('Kind').selectOption('family');
  const row = page.getByRole('listitem').filter({ hasText: email });
  await expect(row).toContainText('Family');
  await expect(row.getByRole('button', { name: /^Invite/ })).toHaveCount(0);

  await row.getByRole('button', { name: `Remove ${email}` }).click();
  const removal = page.waitForResponse(
    (res) => res.request().method() === 'DELETE' && /\/admin\/waitlist\//.test(res.url()),
  );
  await row.getByRole('button', { name: `Remove ${email}` }).click();
  expect((await removal).status(), 'remove').toBe(204);
  await expect(page.getByRole('listitem').filter({ hasText: email })).toHaveCount(0);

  await page.getByRole('button', { name: /^Removed/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: email })).toBeVisible();
});

/** 032 negative: anyone else gets the unknown-route 404 from the API and not-found in the app. */
test('a signed-in non-admin sees not-found at /admin/waitlist @full', async ({ page, api }) => {
  const list = await api.get('admin/waitlist');
  expect(list.status(), 'admin list').toBe(404);

  await page.goto(webUrl('/admin/waitlist'));
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Status' })).toHaveCount(0);
});

/** Joins through the public form and confirms through the mailed link, so the entry is "confirmed". */
async function confirmedEntry(anon: APIRequestContext, email: string): Promise<void> {
  const join = await anon.post('waitlist', { data: { email, kind: 'family', note: 'e2e' } });
  expect(join.status(), 'join').toBe(202);
  let link: string | undefined;
  for (let i = 0; i < 80 && !link; i++) {
    const msg = await latestMessage(stack.mailboxUrl, email);
    link = /https?:\/\/[^\s<>"')\]]+\/waitlist\/confirm\?[^\s<>"')\]]+/
      .exec(msg ? msg.Text + msg.HTML : '')?.[0]
      .replace(/&amp;/g, '&');
    if (!link) await new Promise((r) => setTimeout(r, 250));
  }
  expect(link, 'confirm link in the mailbox').toBeTruthy();
  const res = await anon.get(link!, { maxRedirects: 0 });
  expect(res.status(), 'confirm').toBe(303);
}

/** Invites the entry from its row (optionally with a deck as reader); returns the page showing the row. */
async function inviteFromRow(page: Page, email: string, deckName?: string): Promise<void> {
  await page.goto(webUrl('/admin/waitlist'));
  const row = page.getByRole('listitem').filter({ hasText: email });
  await row.getByRole('button', { name: `Invite ${email}` }).click();
  if (deckName) {
    await row.getByLabel('Deck').selectOption({ label: deckName });
    await row.getByLabel('Role').selectOption('reader');
  }
  const sent = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/admin\/waitlist\/.+\/invite$/.test(r.url()),
  );
  await row.getByRole('button', { name: 'Send' }).click();
  expect((await sent).status(), 'first invite').toBe(201);
}

/** The invited person opens the mailed link in a fresh browser, answers the consent question and arrives. */
async function openInvite(
  browser: Browser,
  email: string,
): Promise<{ guest: Page; close(): Promise<void> }> {
  const context = await browser.newContext({ baseURL: stack.webUrl });
  const guest = await context.newPage();
  await guest.goto(await waitForCallbackLink(stack.mailboxUrl, email));
  await guest.getByRole('button', { name: 'No thanks' }).click();
  return { guest, close: () => context.close() };
}

/** 055 FR-005 (US2): a waitlist invite registers on open, with the deck riding along. */
test('an entry invited with a communal deck lands on it with the welcome, then shows Registered @full', async ({
  adminPage: page,
  anon,
  browser,
  playwright,
}) => {
  const email = `waitlist-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const admin = await signInByMagicLink(playwright, WAITLIST_ADMIN_EMAIL);
  const name = `Ride-along ${randomUUID().slice(0, 6)}`;
  const slug = `ride-${randomUUID().slice(0, 8)}`;
  const deck = await admin.api.post('decks', { data: { name, slug, kind: 'communal' } });
  expect(deck.status(), 'create communal deck').toBe(201);
  await admin.api.dispose();

  await confirmedEntry(anon, email);
  await inviteFromRow(page, email, name);

  const { guest, close } = await openInvite(browser, email);
  await expect(guest).toHaveURL(new RegExp(`/d/${slug}`));
  await expect(guest.getByRole('dialog', { name: /^Welcome to / })).toBeVisible();
  await close();

  await page.goto(webUrl('/admin/waitlist'));
  await page.getByRole('button', { name: /^Invited/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: email })).toContainText('Registered');
});

test('an entry invited with no deck lands on the personal deck @full', async ({
  adminPage: page,
  anon,
  browser,
}) => {
  const email = `waitlist-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  await confirmedEntry(anon, email);
  await inviteFromRow(page, email);

  const { guest, close } = await openInvite(browser, email);
  await expect(guest).toHaveURL(/\/d\/me/);
  await expect(guest.getByRole('dialog', { name: /^Welcome to / })).toHaveCount(0);
  await close();
});
