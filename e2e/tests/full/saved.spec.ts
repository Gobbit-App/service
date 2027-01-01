import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import {
  addSecondStep,
  expect,
  test,
  type Identity,
  type SmokeDeck,
} from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';
import { createCard } from '../smoke/helpers/browse-deck';

/**
 * 067 Saved (US1–US3, SC-001, SC-005, `@full`). The member is in two decks: an editor of the
 * owner's and the owner of a second one, where cards are archived and deleted.
 */

const filters = (page: Page) => page.getByRole('group', { name: 'Filter' });
const filter = (page: Page, name: string) =>
  filters(page).getByRole('button', { name, exact: true });
const row = (page: Page, title: string) =>
  page.getByRole('main').getByRole('link', { name: new RegExp(`^${title}`) });
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

const savedUrl = (label?: string) => new RegExp(label ? `/saved\\?label=${label}$` : '/saved$');

async function expectFilter(page: Page, label: string, name: string): Promise<void> {
  await expect(page).toHaveURL(savedUrl(label));
  await expect(filter(page, name)).toHaveAttribute('aria-pressed', 'true');
}

/** Presses a mark on the open card and waits for the save: the button is optimistic. */
async function mark(page: Page, name: string, method: 'PUT' | 'POST' | 'DELETE'): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        /\/(favorite|reactions\/(like|useful))$/.test(new URL(res.url()).pathname) &&
        res.request().method() === method,
    ),
    page.getByRole('article').getByRole('button', { name, exact: true }).click(),
  ]);
  expect(response.ok()).toBe(true);
}

async function ownDeck(api: APIRequestContext, name?: string): Promise<SmokeDeck> {
  const slug = `smoke-${randomUUID().slice(0, 8)}`;
  const res = await api.post('decks', {
    data: { name: name ?? `Smoke ${slug}`, slug, kind: 'shared' },
  });
  expect(res.status(), `create ${slug}`).toBe(201);
  return (await res.json()) as SmokeDeck;
}

/** A card the member has marked through the API. */
async function marked(
  by: APIRequestContext,
  as: Identity,
  slug: string,
  title: string,
  marks: ('favorite' | 'like' | 'useful')[],
): Promise<string> {
  const id = await createCard(by, slug, { title, categoryIds: [] });
  for (const m of marks) {
    const res =
      m === 'favorite'
        ? await as.api.post(`items/${id}/favorite`)
        : await as.api.put(`items/${id}/reactions/${m}`);
    expect(res.ok(), `${m} ${title}`).toBe(true);
  }
  return id;
}

test.describe('saved', () => {
  test.describe.configure({ timeout: 90_000 });

  test('marked cards are three taps away, filtered, and follow a mark taken back @full', async ({
    api,
    smokeDeck,
    member,
  }) => {
    const me = await member(smokeDeck, 'editor');
    const second = await ownDeck(me.api);
    const soup = await createCard(api, smokeDeck.slug, { title: 'Leek soup', categoryIds: [] });
    const cake = await createCard(me.api, second.slug, { title: 'Plum cake', categoryIds: [] });
    const page = await me.page();

    await page.goto(webUrl(`/i/${soup}`));
    await mark(page, 'Add to favorites', 'POST');
    await mark(page, 'Like', 'PUT');
    await page.goto(webUrl(`/i/${cake}`));
    await mark(page, 'Useful', 'PUT');
    await mark(page, 'Like', 'PUT');

    // SC-001: menu, Saved, row.
    await page.goto(webUrl(`/d/${smokeDeck.slug}`));
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Saved' }).click();
    await row(page, 'Leek soup').click();
    await expect(page).toHaveURL(new RegExp(`/i/${soup}`));
    await expect(page.getByRole('heading', { name: 'Leek soup' })).toBeVisible();

    await page.goto(webUrl('/saved'));
    await expect(row(page, 'Leek soup')).toBeVisible();
    await expect(row(page, 'Plum cake')).toBeVisible();
    await filter(page, 'Liked').click();
    await expectFilter(page, 'like', 'Liked');
    await page.reload();
    await expectFilter(page, 'like', 'Liked');

    await row(page, 'Plum cake').click();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expectFilter(page, 'like', 'Liked');
    await row(page, 'Plum cake').click();
    await expect(page.getByRole('heading', { name: 'Plum cake' })).toBeVisible();
    await page.goBack();
    await expectFilter(page, 'like', 'Liked');

    // A reload on the card keeps the way back.
    await row(page, 'Plum cake').click();
    await expect(page.getByRole('heading', { name: 'Plum cake' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Plum cake' })).toBeVisible();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expectFilter(page, 'like', 'Liked');

    // Take the Like back: it leaves Liked and stays under Useful.
    await row(page, 'Plum cake').click();
    await mark(page, 'Like 1', 'DELETE');
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expectFilter(page, 'like', 'Liked');
    await expect(row(page, 'Leek soup')).toBeVisible();
    await expect(row(page, 'Plum cake')).toHaveCount(0);
    await filter(page, 'Useful').click();
    await expect(row(page, 'Plum cake')).toBeVisible();
    await expect(row(page, 'Leek soup')).toHaveCount(0);
  });

  test('archive and delete from a filter land back on it, and Undo brings the card back @full', async ({
    smokeDeck,
    member,
  }) => {
    const me = await member(smokeDeck, 'reader');
    await addSecondStep(me); // archives and deletes in a deck of their own
    const deck = await ownDeck(me.api);
    await marked(me.api, me, deck.slug, 'Staying card', ['useful']);
    await marked(me.api, me, deck.slug, 'Moving card', ['useful']);
    const page = await me.page();
    await page.goto(webUrl('/saved?label=useful'));

    for (const [action, done] of [
      ['Archive', 'Card archived'],
      ['Delete', 'Card deleted'],
    ] as const) {
      await row(page, 'Moving card').click();
      await page.getByRole('button', { name: 'More actions' }).click();
      if (action === 'Delete') page.once('dialog', (dialog) => void dialog.accept());
      await page.getByRole('menuitem', { name: action }).click();

      await expectFilter(page, 'useful', 'Useful');
      await expect(toast(page, done)).toBeVisible();
      await expect(row(page, 'Staying card')).toBeVisible();
      await expect(row(page, 'Moving card')).toHaveCount(0);

      await toast(page, done).getByRole('button', { name: 'Undo' }).click();
      await expect(row(page, 'Moving card')).toBeVisible();
    }
  });

  test('filters and rows work from the keyboard @full', async ({ smokeDeck, member }) => {
    const me = await member(smokeDeck, 'reader');
    const deck = await ownDeck(me.api);
    const id = await marked(me.api, me, deck.slug, 'Keyed card', ['useful']);
    const page = await me.page();
    await page.goto(webUrl('/saved'));
    await expect(row(page, 'Keyed card')).toBeVisible();

    await filter(page, 'All').focus();
    for (const name of ['Favorites', 'Liked', 'Useful']) {
      await page.keyboard.press('Tab');
      await expect(filter(page, name)).toBeFocused();
    }
    await page.keyboard.press('Enter');
    await expectFilter(page, 'useful', 'Useful');
    await expect(filter(page, 'Useful')).toBeFocused();
    await expect(row(page, 'Keyed card')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(row(page, 'Keyed card')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/i/${id}`));
    await expect(page.getByRole('heading', { name: 'Keyed card' })).toBeVisible();
  });

  test('a 360px phone has no sideways scroll @full', async ({ smokeDeck, member }) => {
    const me = await member(smokeDeck, 'reader');
    const deck = await ownDeck(me.api, 'The extraordinarily long family recipe collection deck');
    const title = `Grandmother's ${'unbelievably'.repeat(6)} long recipe title`;
    await marked(me.api, me, deck.slug, title, ['favorite', 'like', 'useful']);
    const page = await me.page();
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(webUrl('/saved'));
    await expect(row(page, "Grandmother's")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });

  test('offline shows the last list, and says a new filter needs a connection @full', async ({
    smokeDeck,
    member,
  }) => {
    const me = await member(smokeDeck, 'reader');
    const deck = await ownDeck(me.api);
    await marked(me.api, me, deck.slug, 'Cellar card', ['favorite']);
    const page = await me.page();
    await page.goto(webUrl('/saved'));
    await page.evaluate(() => navigator.serviceWorker.ready);
    // Reload once so the page is controlled by the worker, which serves the reload offline.
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(row(page, 'Cellar card')).toBeVisible();
    await filter(page, 'Favorites').click();
    await expect(row(page, 'Cellar card')).toBeVisible();
    await page.waitForTimeout(1500); // the query cache is written to IndexedDB at most once a second

    await me.context.setOffline(true);
    try {
      await filter(page, 'All').click();
      await expect(row(page, 'Cellar card')).toBeVisible();
      await expect(toast(page, 'Showing the last known list')).toBeVisible();
      await page.reload();
      await expect(row(page, 'Cellar card')).toBeVisible();
      await expect(toast(page, 'Showing the last known list')).toBeVisible();
      await expect(
        page.getByText("You're offline — showing cards stored on this device."),
      ).toBeVisible();
      await filter(page, 'Liked').click();
      await expect(
        page.getByText("You're offline. Saved needs a connection the first time."),
      ).toBeVisible();
    } finally {
      await me.context.setOffline(false);
    }
  });
});
