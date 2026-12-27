import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import {
  adminApi,
  assignActiveDomain,
  fakeCloudflare,
  hostUrl,
  requestSignInLink,
} from '../../lib/custom-domain';

/** US2, D597/D615 (@full): what a stranger sees on a deck host, an unknown host and a failed host. */
test('@full - a deck host serves its own public pages only; unknown 421; failed shows not connected', async ({
  playwright,
  browser,
  api,
  smokeDeck,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const other = `other-${randomUUID().slice(0, 8)}`;
  expect(
    (
      await api.post('decks', { data: { name: `Other ${other}`, slug: other, kind: 'shared' } })
    ).status(),
  ).toBe(201);

  const cat = await api.post(`decks/${smokeDeck.slug}/categories`, {
    data: { name: 'Hosts public' },
  });
  const { id: categoryId, slug: categorySlug } = (await cat.json()) as {
    id: string;
    slug: string;
  };
  expect(
    (
      await api.patch(`decks/${smokeDeck.slug}/categories/${categoryId}`, {
        data: { visibility: 'public' },
      })
    ).status(),
  ).toBe(200);
  const item = await api.post(`decks/${smokeDeck.slug}/items`, {
    data: { type: 'text', title: 'Hosts card', body: 'Public body', categoryIds: [categoryId] },
  });
  expect(item.status()).toBe(201);
  const { id: itemId } = (await item.json()) as { id: string };
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );

  const admin = await adminApi(playwright);
  const { id } = await assignActiveDomain(admin, smokeDeck.id, hostname);

  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const unknown = await page.goto(hostUrl(`u${randomUUID().slice(0, 8)}.recipes.localhost`));
    expect(unknown?.status()).toBe(421);

    const root = await page.goto(hostUrl(hostname));
    expect(root?.status()).toBe(200);
    await expect(page.getByText(`Smoke ${smokeDeck.slug}`).first()).toBeVisible();

    const category = await page.goto(hostUrl(hostname, `/c/${categorySlug}`));
    expect(category?.status()).toBe(200);
    await expect(page.getByText('Hosts card').first()).toBeVisible();

    const card = await page.goto(hostUrl(hostname, `/i/${itemId}`));
    expect(card?.status()).toBe(200);
    await expect(page.getByText('Public body').first()).toBeVisible();

    // Another deck's slug is not found here, whatever it is.
    const foreign = await page.goto(hostUrl(hostname, `/p/${other}`));
    expect(foreign?.status()).toBe(404);

    await fakeCloudflare(hostname, { status: 'moved' });
    const checked = await admin.post(`admin/domains/${id}/check`);
    expect(((await checked.json()) as { status: string }).status).toBe('failed');
    // A new context: the first one may legitimately reuse its cached public page.
    const fresh = await browser.newContext();
    const failedPage = await fresh.newPage();
    const failed = await failedPage.goto(hostUrl(hostname));
    expect(failed?.status()).toBe(503);
    await expect(failedPage.getByRole('heading', { name: 'Not connected' })).toBeVisible();
    await expect(failedPage.getByText('Hosts card')).toHaveCount(0);
    await expect(failedPage.getByText(`Smoke ${smokeDeck.slug}`)).toHaveCount(0);
    await fresh.close();
  } finally {
    await context.close();
    await admin.dispose();
  }
});

test('@full - a members-only card on a deck host: signing in from the 404 page lands on the card', async ({
  playwright,
  browser,
  api,
  webDeck,
  member,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  expect((await api.patch(`decks/${webDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );
  const reader = await member(webDeck, 'reader');
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, webDeck.id, hostname);
  await admin.dispose();
  const card = webDeck.items.find((i) => i.type === 'text')!;

  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const missing = await page.goto(hostUrl(hostname, `/i/${card.id}`));
    expect(missing?.status()).toBe(404);
    await page.getByRole('link', { name: 'Open in Gobbit' }).click();
    await requestSignInLink(page, hostname, reader.email);
    await expect(page).toHaveURL(hostUrl(hostname, `/i/${card.id}`));
    await expect(page.getByRole('heading', { name: card.title })).toBeVisible();
  } finally {
    await context.close();
  }
});
