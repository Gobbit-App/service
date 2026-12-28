import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';
import { viewSwitcher } from '../smoke/helpers/deck-header';

/**
 * 069 last checked (`@full`): an imported month makes a card due, "Still correct" takes it out of
 * "Cards to check", the month shows on the card and the public page, and a reader gets neither the
 * view nor the action. The reader language is pinned to 'en', so only the public page reads Hebrew.
 */

const PHONE = { width: 360, height: 780 };

const thisMonth = () =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(),
  );

const stillCorrect = (card: Locator) =>
  card.getByRole('button', { name: 'Still correct', exact: true });

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const chipsUnderAge = (card: Locator) =>
  card.evaluate((el) => {
    const age = el.querySelector('.card__age')!.getBoundingClientRect();
    return [...el.querySelectorAll('.card__chips > *')].filter((chip) => {
      const c = chip.getBoundingClientRect();
      return c.left < age.right && c.right > age.left && c.top < age.bottom && c.bottom > age.top;
    }).length;
  });

/** Makes the category and the deck visible to visitors. */
async function publishDeck(
  api: APIRequestContext,
  deck: { id: string; slug: string },
  categoryId: string,
) {
  const open = await api.patch(`decks/${deck.slug}/categories/${categoryId}`, {
    data: { visibility: 'public' },
  });
  expect(open.status()).toBe(200);
  const published = await api.patch(`decks/${deck.slug}`, { data: { isPublic: true } });
  expect(published.status()).toBe(200);
}

test('an old card is checked from "Cards to check" and shows its month @full', async ({
  page,
  api,
  browser,
  webDeck,
  member,
}) => {
  test.setTimeout(90_000);
  const march = `Boiler service ${webDeck.slug}`;
  const may = `Clinic hours ${webDeck.slug}`;
  const file = [
    '# Smoke chips',
    '',
    `## ${may}`,
    'as-of: 2024-05',
    'Open on weekdays.',
    '',
    `## ${march}`,
    'as of: 2024-03',
    'Serviced once a year.',
  ];

  await page.goto(webUrl(`/d/${webDeck.slug}/import`));
  await page.getByLabel('Paste your notes').fill(file.join('\n'));
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Import 2 cards' }).click();
  await page.getByRole('link', { name: 'Review them' }).click();
  for (const title of [may, march]) {
    const proposal = page.getByRole('article', { name: title });
    await proposal.getByRole('button', { name: 'Publish' }).click();
    await expect(proposal).toHaveCount(0);
  }

  await page.goto(webUrl(`/d/${webDeck.slug}`));
  const card = page.getByRole('article', { name: march });
  await expect(card.getByText('Last checked March 2024')).toBeVisible();

  await page.goto(webUrl(`/d/${webDeck.slug}/to-check`));
  await expect(viewSwitcher(page)).toHaveText('Cards to check');
  // Oldest first, and the deck's new cards are not due.
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article').first()).toHaveAccessibleName(march);

  const id = await card.getByRole('link', { name: march }).getAttribute('href');
  const saved = page.waitForResponse((res) => res.url().endsWith('/still-correct'));
  await stillCorrect(card).click();
  expect((await saved).status()).toBe(200);
  await expect(
    page.getByRole('status').filter({ hasText: 'Marked as still correct' }),
  ).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('article', { name: may })).toBeVisible();

  await page.goto(webUrl(id!));
  await expect(card.getByText(`Last checked ${thisMonth()}`)).toBeVisible();
  const itemId = id!.split('/').pop()!;
  const edited = `${march} (moved)`;
  expect((await api.patch(`items/${itemId}`, { data: { title: edited } })).status()).toBe(200);
  await page.reload();
  await expect(
    page.getByRole('article', { name: edited }).getByText(`Last checked ${thisMonth()}`),
  ).toBeVisible();

  const cats = (await (await api.get(`decks/${webDeck.id}/categories`)).json()) as {
    data: { id: string; name: string }[];
  };
  await publishDeck(api, webDeck, cats.data.find((c) => c.name === 'Smoke chips')!.id);
  // A fresh context: the owner's would be redirected into the app.
  const visitor = await browser.newContext();
  try {
    const open = await visitor.newPage();
    await open.goto(webUrl(`/p/${webDeck.slug}/i/${itemId}`));
    await expect(open.getByText(`Last checked ${thisMonth()}`)).toBeVisible();
  } finally {
    await visitor.close();
  }

  const reader = await member(webDeck, 'reader');
  const theirs = await reader.page();
  await theirs.goto(webUrl(`/d/${webDeck.slug}`));
  const due = theirs.getByRole('article', { name: may });
  await expect(due.getByText('Last checked May 2024')).toBeVisible();
  await expect(stillCorrect(due)).toHaveCount(0);
  await due.getByRole('button', { name: 'More actions' }).click();
  await expect(theirs.getByRole('menuitem').first()).toBeVisible();
  await expect(theirs.getByRole('menuitem', { name: 'Still correct' })).toHaveCount(0);
  await theirs.keyboard.press('Escape');
  await viewSwitcher(theirs).click();
  await expect(theirs.getByRole('menuitemradio', { name: 'All' })).toBeVisible();
  await expect(theirs.getByRole('menuitemradio', { name: 'Cards to check' })).toHaveCount(0);
});

test('a Hebrew deck fits a 360px phone in the list, the card and the public page @full', async ({
  page,
  api,
  browser,
  smokeDeck,
}) => {
  test.setTimeout(60_000);
  const title = 'שעות הפתיחה של המרפאה השכונתית בחגים ובימי שישי וערבי חג';
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { language: 'he' } })).status()).toBe(
    200,
  );
  const cat = await api.post(`decks/${smokeDeck.id}/categories`, {
    data: { name: 'בריאות ומשפחה', slug: 'health' },
  });
  expect(cat.status()).toBe(201);
  const { id: categoryId } = (await cat.json()) as { id: string };
  // Enough chips to crowd the card footer.
  const categoryIds = [categoryId];
  for (const [slug, name] of [
    ['upkeep', 'תחזוקת הבית והגינה והמחסן'],
    ['school', 'בית ספר'],
  ]) {
    const more = await api.post(`decks/${smokeDeck.id}/categories`, { data: { name, slug } });
    expect(more.status()).toBe(201);
    categoryIds.push(((await more.json()) as { id: string }).id);
  }
  const imported = await api.post(`decks/${smokeDeck.id}/imports`, {
    data: {
      label: 'e2e',
      rows: [{ type: 'text', title, body: 'פתוח בימי חול.', categoryIds, asOf: '2024-03' }],
    },
  });
  expect(imported.status()).toBe(200);
  const queue = (await (await api.get(`decks/${smokeDeck.id}/review`)).json()) as {
    data: { item: { id: string } }[];
  };
  const { id } = queue.data[0]!.item;
  expect((await api.post(`items/${id}/publish`, { data: {} })).status()).toBe(200);
  await publishDeck(api, smokeDeck, categoryId);

  await page.setViewportSize(PHONE);
  for (const path of [`/d/${smokeDeck.slug}/to-check`, `/i/${id}`]) {
    await page.goto(webUrl(path));
    const card = page.getByRole('article', { name: title });
    await expect(card.getByText('Last checked March 2024')).toBeVisible();
    await expect(stillCorrect(card)).toBeVisible();
    expect(await overflow(page), `${path} scrolls sideways`).toBe(0);
    expect(await chipsUnderAge(card), `${path}: a chip sits under the card's age`).toBe(0);
  }

  const visitor = await browser.newContext({ viewport: PHONE });
  try {
    const open = await visitor.newPage();
    await open.goto(webUrl(`/p/${smokeDeck.slug}/i/${id}`));
    await expect(open.getByText('נבדק לאחרונה במרץ 2024')).toBeVisible();
    expect(await overflow(open), 'public page scrolls sideways').toBe(0);
  } finally {
    await visitor.close();
  }
});
