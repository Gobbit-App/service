import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { stack } from '../../lib/stack';
import { adminApi, assignActiveDomain, hostUrl } from '../../lib/custom-domain';

/** US3, FR-024 (@full): the main app opens a deck on its host signed in, once; main stays signed in. */
test('@full - the deck opens on its host signed in; a reused hand-off shows sign-in; main session survives', async ({
  playwright,
  browser,
  smokeDeck,
  member,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const reader = await member(smokeDeck, 'editor');
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  // From the main app: opening the deck lands on its host with a session.
  const page = await reader.page();
  await page.goto(`${stack.webUrl}/d/${smokeDeck.slug}`);
  await page.waitForURL((url) => url.hostname === hostname);
  await expect
    .poll(async () => page.evaluate(async () => (await fetch('/api/me')).status))
    .toBe(200);

  // The main session still works after acting on the deck host.
  const act = await page.evaluate(async () => (await fetch('/api/me')).status);
  expect(act).toBe(200);
  expect((await reader.api.get('me')).status()).toBe(200);

  // A hand-off URL signs in once; the second use shows the sign-in screen.
  const res = await reader.api.post(`decks/${smokeDeck.id}/handoff`, { data: {} });
  expect(res.status()).toBe(200);
  const { url } = (await res.json()) as { url: string };
  expect(new URL(url).hostname).toBe(hostname);

  const first = await browser.newContext();
  const second = await browser.newContext();
  try {
    const a = await first.newPage();
    await a.goto(url);
    await expect
      .poll(async () => a.evaluate(async () => (await fetch('/api/me')).status))
      .toBe(200);

    const b = await second.newPage();
    await b.goto(url);
    await expect(b.getByRole('heading', { name: 'That link was already used' })).toBeVisible();
    await b.getByRole('link', { name: 'Try again' }).click();
    await expect(b.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
    expect((await b.evaluate(async () => (await fetch('/api/me')).status)) as number).toBe(401);
    expect((await second.cookies(hostUrl(hostname))).map((c) => c.name)).not.toContain(
      '__Host-gobbit_session',
    );
  } finally {
    await first.close();
    await second.close();
  }
  expect((await reader.api.get('me')).status()).toBe(200);
});

/** 067 FR-014 (@full): Saved on main opens a domain deck's card there; Saved there lists only that deck. */
test('@full - a saved card opens on its deck host from Saved, which lists only that deck there', async ({
  playwright,
  api,
  smokeDeck,
  member,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const reader = await member(smokeDeck, 'editor');
  const otherSlug = `smoke-${randomUUID().slice(0, 8)}`;
  const other = await reader.api.post('decks', {
    data: { name: `Smoke ${otherSlug}`, slug: otherSlug, kind: 'shared' },
  });
  expect(other.status()).toBe(201);
  const save = async (by: typeof api, slug: string, title: string): Promise<string> => {
    const res = await by.post(`decks/${slug}/items`, {
      data: { type: 'text', title, body: `${title} body` },
    });
    expect(res.status()).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect((await reader.api.post(`items/${id}/favorite`)).status()).toBeLessThan(300);
    return id;
  };
  const id = await save(api, smokeDeck.slug, 'Hosted card');
  await save(reader.api, otherSlug, 'Elsewhere card');
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  const page = await reader.page();
  await page.goto(`${stack.webUrl}/saved`);
  await expect(page.getByRole('link', { name: /Elsewhere card/ })).toBeVisible();
  await page.getByRole('link', { name: /Hosted card/ }).click();
  await page.waitForURL((url) => url.hostname === hostname && url.pathname === `/i/${id}`);
  await expect(page.getByRole('heading', { name: 'Hosted card' })).toBeVisible();

  await page.goto(hostUrl(hostname, '/saved'));
  await expect(page.getByRole('link', { name: /Hosted card/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Elsewhere card/ })).toHaveCount(0);

  // FR-005: a row opened on the deck host comes back to Saved there.
  await page.getByRole('link', { name: /Hosted card/ }).click();
  await page.waitForURL((url) => url.hostname === hostname && url.pathname === `/i/${id}`);
  await expect(page.getByRole('heading', { name: 'Hosted card' })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await page.waitForURL((url) => url.hostname === hostname && url.pathname === '/saved');
  await expect(page.getByRole('link', { name: /Hosted card/ })).toBeVisible();
});
