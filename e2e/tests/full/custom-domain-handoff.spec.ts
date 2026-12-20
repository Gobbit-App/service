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
