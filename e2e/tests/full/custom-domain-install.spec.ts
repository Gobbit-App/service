import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { adminApi, assignActiveDomain, hostUrl, signInOnHost } from '../../lib/custom-domain';

/** US6, FR-017/FR-018 (@full): the deck host installs as the deck and its worker opens the app offline. */
test('@full - the deck host manifest is the deck; the worker keeps the public page online and the last-read category offline', async ({
  playwright,
  browser,
  api,
  smokeDeck,
  member,
}) => {
  test.setTimeout(60_000);
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const cat = await api.post(`decks/${smokeDeck.slug}/categories`, { data: { name: 'Install' } });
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
    data: { type: 'text', title: 'Install card', body: 'Install body', categoryIds: [categoryId] },
  });
  expect(item.status()).toBe(201);
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );
  const reader = await member(smokeDeck, 'reader');
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const page = await context.newPage();
    const manifest = await (
      await page.request.get(hostUrl(hostname, '/manifest.webmanifest'))
    ).json();
    expect(manifest).toMatchObject({
      name: `Smoke ${smokeDeck.slug}`,
      short_name: `Smoke ${smokeDeck.slug}`,
      start_url: '/',
      scope: '/',
      share_target: { action: '/share' },
    });

    await signInOnHost(page, hostname, reader.email);
    await page.goto(hostUrl(hostname, `/c/${categorySlug}`));
    await expect(page.getByText('Install card').first()).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    // Reload once so the page is controlled by the worker.
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(page.getByText('Install card').first()).toBeVisible();

    // `/` lands a reader on the deck's Browse (all cards): read it online, then wait for the cache write.
    await page.goto(hostUrl(hostname));
    await expect(page.getByText('Install card').first()).toBeVisible();
    await page.waitForTimeout(3000); // the query cache is written to IndexedDB at most once a second
    await page.goto(hostUrl(hostname, `/c/${categorySlug}`));
    await expect(page.getByText('Install card').first()).toBeVisible();
    await page.waitForTimeout(1500);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Install card').first()).toBeVisible();

    // The installed app starts at `/`: offline it opens the deck's saved Browse (the last deck, as on the main host).
    await page.goto(hostUrl(hostname));
    await expect(
      page.getByText("You're offline — showing cards stored on this device."),
    ).toBeVisible();
    await expect(page.getByText('Install card').first()).toBeVisible();
    await expect(page.getByText("these cards aren't saved")).toHaveCount(0);
    await context.setOffline(false);

    // Signed out with the worker installed, `/` is still the server-rendered public page (D608).
    await context.clearCookies();
    await page.goto(hostUrl(hostname));
    await expect(page.getByRole('link', { name: 'Install card' })).toBeVisible();
    await expect(page.locator('#root')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
