import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { test, expect, signInByMagicLink } from '../../fixtures/identity';
import { waitForCallbackLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

/** 057: a person who came in by an invite link is offered their own deck on a later day, once. */

const DAY_MS = 24 * 60 * 60 * 1000;
const CARD = 'Own-deck note card';

const note = (page: Page) => page.getByRole('region', { name: 'Your cards' });
const welcome = (page: Page) => page.getByRole('dialog', { name: /^Welcome to/ });

/** A fresh address joins `deck` through a single-use link, then closes consent and the welcome (the list view never shows "How to browse", D537). */
async function joinByLink(
  browser: Browser,
  owner: APIRequestContext,
  deck: { id: string; slug: string },
): Promise<{ page: Page; email: string }> {
  const name = `Link ${randomUUID().slice(0, 6)}`;
  const created = await owner.post(`decks/${deck.id}/invite-links`, {
    data: { name, role: 'reader' },
  });
  expect(created.status(), 'create invite link').toBe(201);
  const list = await owner.get(`decks/${deck.id}/invite-links`);
  const { links } = (await list.json()) as { links: { name: string; url: string }[] };
  const token = new URL(links.find((l) => l.name === name)!.url).searchParams.get('t')!;

  const email = `note-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  const page = await context.newPage();
  await page.goto(`/join?t=${encodeURIComponent(token)}`);
  await page.getByRole('button', { name: 'Join' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await page.goto(await waitForCallbackLink(stack.mailboxUrl, email));
  await expect(page).toHaveURL(new RegExp(`/d/${deck.slug}$`));

  await page
    .getByRole('dialog', { name: 'Help improve Gobbit?' })
    .getByRole('button', { name: 'No thanks' })
    .click();
  await welcome(page).getByRole('button', { name: 'Start reading' }).click();
  await expect(welcome(page)).toHaveCount(0);

  // Same day: no note, even after a reload.
  await page.reload();
  await expect(page.getByText(CARD).first()).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  return { page, email };
}

/** Moves this page's clock one day on and loads the deck again. */
async function nextDay(page: Page, slug: string): Promise<void> {
  await page.clock.install({ time: Date.now() + DAY_MS });
  await page.goto(`/d/${slug}`);
}

test.describe('own-deck note', () => {
  test.beforeEach(async ({ api, smokeDeck }) => {
    const res = await api.post(`decks/${smokeDeck.slug}/items`, {
      data: { type: 'text', title: CARD, body: 'Body' },
    });
    expect(res.status(), 'create card').toBe(201);
  });

  test('shows on a later day above the first card; Open my deck lands on /d/me and it never returns @full', async ({
    playwright,
    browser,
    api,
    smokeDeck,
  }) => {
    const { page, email } = await joinByLink(browser, api, smokeDeck);

    await nextDay(page, smokeDeck.slug);
    await expect(note(page)).toBeVisible();
    await expect(page.getByText(CARD).first()).toBeVisible();

    await note(page).getByRole('button', { name: 'Open my deck' }).click();
    await expect(page).toHaveURL(/\/d\/me(\/|\?|$)/);

    await page.goto(`/d/${smokeDeck.slug}`);
    await expect(page.getByText(CARD).first()).toBeVisible();
    await expect(note(page)).toHaveCount(0);

    // Another device: done is kept on the account.
    const second = await signInByMagicLink(playwright, email);
    const other = await browser.newContext({
      baseURL: stack.webUrl,
      storageState: await second.api.storageState(),
    });
    try {
      const answered = await second.api.put('me/analytics-consent', {
        data: { value: 'declined', source: 'settings' },
      });
      expect(answered.status()).toBe(200);
      const otherPage = await other.newPage();
      await otherPage.clock.install({ time: Date.now() + DAY_MS });
      await otherPage.goto(`/d/${smokeDeck.slug}`);
      await expect(otherPage.getByText(CARD).first()).toBeVisible();
      await expect(note(otherPage)).toHaveCount(0);
    } finally {
      await other.close();
      await second.api.dispose();
    }
    await page.context().close();
  });

  test('Got it closes the note for good @full', async ({ browser, api, smokeDeck }) => {
    const { page } = await joinByLink(browser, api, smokeDeck);

    await nextDay(page, smokeDeck.slug);
    await expect(note(page)).toBeVisible();
    await note(page).getByRole('button', { name: 'Got it' }).click();
    await expect(note(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(CARD).first()).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    await page.context().close();
  });

  test('Open my deck shows the empty own deck; add a card, start a deck, then the card shows @full', async ({
    browser,
    api,
    smokeDeck,
  }) => {
    const { page } = await joinByLink(browser, api, smokeDeck);
    await nextDay(page, smokeDeck.slug);
    await note(page).getByRole('button', { name: 'Open my deck' }).click();
    await expect(page).toHaveURL(/\/d\/me(\/|\?|$)/);
    await expect(page.getByText('Your own deck')).toBeVisible();

    await page.getByRole('link', { name: 'Add a card' }).click();
    await expect(page).toHaveURL(/\/d\/me\/new/);
    await page.getByRole('link', { name: 'Close' }).click();
    await expect(page).toHaveURL(/\/d\/me(\?|$)/);

    await page.getByRole('button', { name: 'Start a deck to share' }).click();
    await page.getByLabel('Deck name').fill(`own-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Create deck' }).click();
    await expect(page).toHaveURL(/\/d\/[^/]+\/settings$/);

    const mine = `Mine ${randomUUID().slice(0, 6)}`;
    await page.goto('/d/me/new?type=text');
    await page.getByLabel('Title', { exact: true }).fill(mine);
    await page.getByLabel('Title', { exact: true }).press('Control+Enter');
    await expect(page.getByRole('heading', { name: mine })).toBeVisible();
    await page.goto('/d/me');
    await expect(page.getByText(mine).first()).toBeVisible();
    await expect(page.getByText('Your own deck')).toHaveCount(0);
    await page.context().close();
  });

  test('no note for a person who owns a shared deck, or for the deck owner @full', async ({
    browser,
    api,
    smokeDeck,
  }) => {
    const { page } = await joinByLink(browser, api, smokeDeck);
    const slug = `own-${randomUUID().slice(0, 8)}`;
    const created = await page.request.post('/api/decks', {
      data: { name: slug, slug, kind: 'shared' },
    });
    expect(created.status(), 'create shared deck').toBe(201);

    await nextDay(page, smokeDeck.slug);
    await expect(page.getByText(CARD).first()).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    await page.context().close();

    const ownerContext = await browser.newContext({
      baseURL: stack.webUrl,
      storageState: await api.storageState(),
    });
    const ownerPage = await ownerContext.newPage();
    await nextDay(ownerPage, smokeDeck.slug);
    await expect(ownerPage.getByText(CARD).first()).toBeVisible();
    await expect(note(ownerPage)).toHaveCount(0);
    await ownerContext.close();
  });
});
