import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { stack } from '../../lib/stack';
import { adminApi, assignActiveDomain, hostUrl, signInOnHost } from '../../lib/custom-domain';

/** D598, D606, FR-006/FR-009/FR-010: one deck on its own host, end to end through Caddy and the API. */
test('@smoke - a deck on its own domain: strangers read it, a member signs in there and stays scoped', async ({
  playwright,
  browser,
  api,
  smokeDeck,
  member,
}) => {
  // Three labels: `recipes.localhost` alone is refused as an apex (tldts has no suffix for it).
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const cat = await api.post(`decks/${smokeDeck.slug}/categories`, {
    data: { name: 'Smoke public' },
  });
  const { id: categoryId } = (await cat.json()) as { id: string };
  expect(
    (
      await api.patch(`decks/${smokeDeck.slug}/categories/${categoryId}`, {
        data: { visibility: 'public' },
      })
    ).status(),
  ).toBe(200);
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );
  const reader = await member(smokeDeck, 'editor');
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  const root = await strangerPage.goto(hostUrl(hostname));
  expect(root?.status()).toBe(200);
  await expect(strangerPage.getByText(`Smoke ${smokeDeck.slug}`).first()).toBeVisible();
  await stranger.close();

  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await signInOnHost(page, hostname, reader.email);
    const cookies = await context.cookies(hostUrl(hostname));
    expect(cookies.map((c) => c.name)).toContain('__Host-gobbit_session');

    // The session works on the host: the API answers /me with this one deck.
    const me = await page.evaluate(async () => (await fetch('/api/me')).json());
    expect(me.decks).toHaveLength(1);
    expect(me.decks[0].slug).toBe(smokeDeck.slug);

    // The deck is the whole site: no switcher, no deck list to go back to, the bell stays here.
    await page.goto(hostUrl(hostname, `/d/${smokeDeck.slug}`));
    const title = page.getByRole('heading', { level: 1, name: `Smoke ${smokeDeck.slug}` });
    await expect(title).toBeVisible();
    await expect(page.getByRole('button', { name: 'Switch deck' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: /Notifications/ }).click();
    await page.waitForURL((url) => url.hostname === hostname && url.pathname === '/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();

    // Invite links redirect to /join, which is a page of the deck host too.
    await page.goto(hostUrl(hostname, '/join'));
    await expect(page.getByRole('heading', { name: 'Page not found' })).toHaveCount(0);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();

    // An account action is refused here and points at the main site. The "Continue on the main site"
    // screen has no UI trigger on a deck host yet (the menu links leave the host), so the API answer is checked.
    const refused = await page.evaluate(async () => {
      const res = await fetch('/api/auth/logout-all', { method: 'POST' });
      return { status: res.status, problem: await res.json() };
    });
    expect(refused.status).toBe(403);
    expect(refused.problem).toMatchObject({
      type: '/problems/account-action',
      mainUrl: stack.webUrl,
    });
  } finally {
    await context.close();
  }
});
