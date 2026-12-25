import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';
import {
  browseUrl,
  createCard,
  dockButton,
  fullView,
  skipHint,
} from '../smoke/helpers/browse-deck';

/**
 * 066 reactions (FR-006, FR-009, FR-011, `@full`): totals on every member surface, a press from
 * search, offline, and nothing on the public page. The reader language is pinned to 'en', so
 * the Hebrew words are unit-tested only.
 */

const TITLE = 'Lemon cake';
const CATEGORY = { name: 'Baking', slug: 'baking' };

const button = (card: Locator, name: string) => card.getByRole('button', { name, exact: true });

/** Both buttons with their totals, and whether the viewer's own are set. */
async function expectReactions(
  card: Locator,
  like: [name: string, mine: boolean],
  useful: [name: string, mine: boolean],
): Promise<void> {
  for (const [name, mine] of [like, useful]) {
    await expect(button(card, name)).toHaveAttribute('aria-pressed', String(mine));
  }
}

/** Presses and waits for the save: the button is optimistic, so its look proves nothing. */
async function press(page: Page, target: Locator, method: 'PUT' | 'DELETE'): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/reactions/') && res.request().method() === method,
    ),
    target.click(),
  ]);
  expect(response.status()).toBe(200);
}

test.describe('reactions', () => {
  test.describe.configure({ timeout: 60_000 });

  let categoryId: string;
  let id: string;

  test.beforeEach(async ({ api, smokeDeck }) => {
    const res = await api.post(`decks/${smokeDeck.id}/categories`, { data: CATEGORY });
    expect(res.status()).toBe(201);
    categoryId = ((await res.json()) as { id: string }).id;
    id = await createCard(api, smokeDeck.slug, { title: TITLE, categoryIds: [categoryId] });
  });

  test('another member sees both totals everywhere and reacts from search @full', async ({
    page,
    smokeDeck,
    member,
  }) => {
    const reader = await member(smokeDeck, 'reader');
    const b = await reader.page();
    await skipHint(b);

    await page.goto(webUrl(`/i/${id}`));
    const mine = page.getByRole('article', { name: TITLE });
    await press(page, button(mine, 'Like'), 'PUT');
    await press(page, button(mine, 'Useful'), 'PUT');

    const theirs = b.getByRole('article', { name: TITLE });
    const seen = (card: Locator) => expectReactions(card, ['Like 1', false], ['Useful 1', false]);

    await b.goto(webUrl(`/d/${smokeDeck.slug}`));
    await seen(theirs);
    await b.goto(browseUrl(smokeDeck.slug, `c=${CATEGORY.slug}&i=${id}`));
    await seen(b.locator('.browse__stage').getByRole('article', { name: TITLE }));
    await dockButton(b, 'Full view').click();
    await seen(fullView(b, TITLE));
    await b.goto(webUrl(`/i/${id}`));
    await seen(theirs);

    await b.goto(webUrl(`/d/${smokeDeck.slug}/search?q=lemon`));
    const hit = b.locator('.search-hit').filter({ hasText: TITLE });
    await seen(hit);
    await press(b, button(hit, 'Useful 1'), 'PUT');
    await expectReactions(hit, ['Like 1', false], ['Useful 2', true]);

    await page.reload();
    await expectReactions(mine, ['Like 1', true], ['Useful 2', true]);
    await press(page, button(mine, 'Like 1'), 'DELETE');
    await page.reload();
    await expectReactions(mine, ['Like', false], ['Useful 2', true]);
  });

  test('a row too narrow for the words stays on one line without them @full', async ({
    page,
    api,
  }) => {
    expect((await api.put(`items/${id}/reactions/like`)).status()).toBe(200);
    await page.goto(webUrl(`/i/${id}`));
    const card = page.getByRole('article', { name: TITLE });
    const like = button(card, 'Like 1');
    const word = like.locator('.button__label');
    const top = async (target: Locator) => (await target.boundingBox())?.y;
    const width = async () => (await word.boundingBox())?.width ?? 0;
    expect(await width()).toBeGreaterThan(1);

    // Two members can't make totals long enough to crowd a phone, so the row is narrowed.
    const row = card.getByRole('group', { name: 'Reactions' });
    await row.evaluate((el) => (el.style.width = '130px'));
    await expect.poll(width).toBeLessThanOrEqual(1);
    await expect(like.locator('.button__count')).toBeVisible();
    expect(await top(button(card, 'Useful'))).toBe(await top(like));

    await row.evaluate((el) => (el.style.width = ''));
    await expect.poll(width).toBeGreaterThan(1);
  });

  test('offline the buttons keep their totals, say why and do not act @full', async ({
    page,
    context,
    api,
  }) => {
    expect((await api.put(`items/${id}/reactions/like`)).status()).toBe(200);
    await page.goto(webUrl(`/i/${id}`));
    const card = page.getByRole('article', { name: TITLE });
    await expectReactions(card, ['Like 1', true], ['Useful', false]);

    await context.setOffline(true);
    try {
      for (const name of ['Like 1', 'Useful']) {
        await expect(button(card, name)).toHaveAttribute('aria-disabled', 'true');
        await expect(button(card, name)).toHaveAttribute('data-tip', /needs a connection/);
        await button(card, name).click({ force: true });
      }
      await expectReactions(card, ['Like 1', true], ['Useful', false]);
    } finally {
      await context.setOffline(false);
    }
    const saved = await api.get(`items/${id}`);
    expect(((await saved.json()) as { reactions: unknown }).reactions).toEqual({
      like: { count: 1, mine: true },
      useful: { count: 0, mine: false },
    });
  });

  test('the public card page has neither button nor total @full', async ({
    api,
    browser,
    smokeDeck,
  }) => {
    for (const kind of ['like', 'useful']) {
      expect((await api.put(`items/${id}/reactions/${kind}`)).status()).toBe(200);
    }
    const open = await api.patch(`decks/${smokeDeck.slug}/categories/${categoryId}`, {
      data: { visibility: 'public' },
    });
    expect(open.status()).toBe(200);
    const published = await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } });
    expect(published.status()).toBe(200);

    // A fresh context: the owner's would be redirected into the app.
    const visitor = await browser.newContext();
    try {
      const page = await visitor.newPage();
      await page.goto(webUrl(`/p/${smokeDeck.slug}/i/${id}`));
      await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
      await expect(page.getByRole('button', { name: /^(Like|Useful)/ })).toHaveCount(0);
      await expect(page.getByText(/^(Like|Useful)( \d+)?$/)).toHaveCount(0);
    } finally {
      await visitor.close();
    }
  });
});
