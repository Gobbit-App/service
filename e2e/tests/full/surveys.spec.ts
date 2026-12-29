import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/** 056 surveys (`@full`): closed results stay hidden until a maintainer shows them now. */

const pad = (n: number) => String(n).padStart(2, '0');

async function createSurvey(
  page: Page,
  slug: string,
  title: string,
  opts: { closed?: boolean; named?: boolean; visitors?: boolean } = { closed: true },
): Promise<void> {
  await page.goto(`/d/${slug}/new?type=survey`);
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Answer 1', { exact: true }).fill('Pizza');
  await page.getByLabel('Answer 2', { exact: true }).fill('Falafel');
  const day = new Date(Date.now() + 3 * 86_400_000);
  await page
    .getByLabel('Deadline', { exact: true })
    .fill(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T18:00`);
  await page.getByRole('radio', { name: opts.closed ? /^Closed/ : /^Open/ }).check();
  if (opts.named) await page.getByLabel('Anonymous answers', { exact: true }).uncheck();
  if (opts.visitors) await page.getByLabel('Show to visitors', { exact: true }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(new RegExp(`/d/${slug}$`));
}

test('closed results stay hidden until the maintainer shows them now @full', async ({
  webDeck,
  member,
}) => {
  test.setTimeout(30_000);
  const maintainer = await member(webDeck, 'maintainer');
  const author = await maintainer.context.newPage();
  const title = `Closed ${webDeck.slug}`;
  await createSurvey(author, webDeck.slug, title);

  const reader = await member(webDeck, 'reader');
  const readerPage = await reader.context.newPage();
  await readerPage.goto(`/d/${webDeck.slug}`);
  const readerCard = readerPage.getByRole('article').filter({ hasText: title });
  await readerCard.getByRole('link', { name: 'Take survey' }).click();
  await readerCard.getByLabel('Falafel', { exact: true }).check();
  await readerCard.getByRole('button', { name: 'Send answer' }).click();
  await expect(readerCard).toContainText('You answered: Falafel');
  await expect(readerCard).toContainText('Results show when the survey closes');

  await author.reload();
  const card = author.getByRole('article').filter({ hasText: title });
  await card.getByRole('button', { name: 'More actions' }).click();
  await author.getByRole('menuitem', { name: 'Show results now' }).click();
  await author.getByRole('dialog').getByRole('button', { name: 'Show results now' }).click();
  await expect(author.getByRole('dialog')).toBeHidden();
  await expect(card).toContainText('1 person answered');

  await readerPage.reload();
  const shown = readerPage.getByRole('article').filter({ hasText: title });
  await expect(shown).toContainText('1 person answered');
  await expect(shown).toContainText('Falafel');
  await expect(shown).toContainText('100%');
  await expect(shown).not.toContainText('Results show when the survey closes');
});

test('a named survey needs a username, then lists who answered @full', async ({
  webDeck,
  member,
}) => {
  const maintainer = await member(webDeck, 'maintainer');
  const author = await maintainer.context.newPage();
  const title = `Named ${webDeck.slug}`;
  await createSurvey(author, webDeck.slug, title, { named: true });

  const reader = await member(webDeck, 'reader');
  const page = await reader.context.newPage();
  await page.goto(`/d/${webDeck.slug}`);
  const card = page.getByRole('article').filter({ hasText: title });
  await card.getByRole('link', { name: 'Take survey' }).click();
  await expect(card).toContainText('Not anonymous: your username shows with your answer');
  await expect(card).toContainText('You need a username to answer this survey.');
  await expect(card.getByRole('link', { name: 'Set a username' })).toBeVisible();
  await expect(card.getByLabel('Pizza', { exact: true })).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Send answer' })).toBeDisabled();

  const username = `u${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const res = await reader.api.patch('me/profile', { data: { username } });
  expect(res.status(), 'set username').toBe(200);

  await page.reload();
  const answerCard = page.getByRole('article').filter({ hasText: title });
  await answerCard.getByLabel('Pizza', { exact: true }).check();
  await answerCard.getByRole('button', { name: 'Send answer' }).click();
  await expect(answerCard).toContainText('You answered: Pizza');
  await expect(answerCard).toContainText('1 person answered');
  await answerCard.getByRole('button', { name: 'See who answered' }).click();
  await expect(answerCard).toContainText(username);
});

test('an editor sees the Survey tile disabled, with its reason on the tile @full', async ({
  webDeck,
  member,
}) => {
  const editor = await member(webDeck, 'editor');
  const page = await editor.context.newPage();
  const reason = 'Only deck admins (owners and maintainers) can create surveys';
  // D302: `?type=survey` falls back to the chooser for someone who can't create one.
  await page.goto(`/d/${webDeck.slug}/new?type=survey`);
  const tile = page.getByRole('radio', { name: 'Survey' });
  await expect(tile).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0);

  await expect(tile).toContainText(reason);
  // `force`: Playwright never clicks an aria-disabled element; a tap must not pick it.
  await tile.click({ force: true });
  await expect(page).toHaveURL(/\?type=survey$/);
});

test('visitors see an opted-in survey on the public page, without a form @full', async ({
  page,
  api,
  anon,
  member,
}) => {
  test.setTimeout(60_000);
  const slug = `smoke-${Math.random().toString(36).slice(2, 10)}`;
  const created = await api.post('decks', {
    data: { name: `Public ${slug}`, slug, kind: 'communal' },
  });
  expect(created.status(), 'create communal deck').toBe(201);
  const deck = (await created.json()) as { id: string };
  const { data: cats } = (await (await api.get(`decks/${deck.id}/categories`)).json()) as {
    data: { id: string }[];
  };
  for (const { id } of cats) {
    await api.patch(`decks/${slug}/categories/${id}`, { data: { visibility: 'public' } });
  }
  expect((await api.patch(`decks/${slug}`, { data: { isPublic: true } })).status()).toBe(200);

  await page.goto(`/d/${slug}/settings`);
  const patch = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/decks/${deck.id}`),
  );
  await page.getByRole('switch', { name: 'Show surveys to visitors' }).click();
  expect((await patch).status(), 'deck PATCH').toBe(200);

  const maintainer = await member(deck, 'maintainer');
  const author = await maintainer.context.newPage();
  const title = `Visitors ${slug}`;
  await createSurvey(author, slug, title, { closed: false, visitors: true });

  const res = await anon.get(webUrl(`/p/${slug}`), { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain(title);
  // the page keeps its search form; a survey adds no answer inputs
  expect(html).not.toMatch(/type="(radio|checkbox)"/);
});

test('a proposed survey cannot be published without a deadline @full', async ({
  page,
  api,
  webDeck,
}) => {
  const title = `Proposed ${webDeck.slug}`;
  const cats = await api.get(`decks/${webDeck.id}/categories`);
  const { data } = (await cats.json()) as { data: { id: string; isDefault: boolean }[] };
  const res = await api.post(`decks/${webDeck.slug}/items`, {
    data: {
      type: 'survey',
      title,
      status: 'proposed',
      categoryIds: data.filter((c) => c.isDefault).map((c) => c.id),
      payload: { answers: ['Pizza', 'Falafel'], deadline: null },
    },
  });
  expect(res.status(), 'create proposed survey').toBe(201);
  const { id } = (await res.json()) as { id: string };

  await page.goto(`/d/${webDeck.slug}/review`);
  const card = page.getByRole('article', { name: title });
  await card.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'deadline' })).toBeVisible();

  const deadline = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const patched = await api.patch(`items/${id}`, {
    data: { payload: { answers: ['Pizza', 'Falafel'], deadline } },
  });
  expect(patched.status(), 'set deadline').toBe(200);

  await page.reload();
  const again = page.getByRole('article', { name: title });
  await again.getByRole('button', { name: 'Publish' }).click();
  await expect(again).toHaveCount(0);

  await page.goto(`/d/${webDeck.slug}`);
  await expect(page.getByRole('article').filter({ hasText: title })).toBeVisible();
});
