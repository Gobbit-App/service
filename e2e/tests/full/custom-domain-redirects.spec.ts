import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { stack } from '../../lib/stack';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { waitForCallbackLink } from '../../lib/mailbox';
import { adminApi, assignActiveDomain, hostUrl } from '../../lib/custom-domain';

/** US4, FR-015 (@full): old main-domain links converge on the deck host; invites name it; hand-off lands there. */
test('@full - main-domain page, share and invite links redirect to the host; invites accept there; /d hands off', async ({
  playwright,
  browser,
  api,
  anon,
  user,
  smokeDeck,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const cat = await api.post(`decks/${smokeDeck.slug}/categories`, { data: { name: 'Redir' } });
  const { id: categoryId } = (await cat.json()) as { id: string };
  expect(
    (
      await api.patch(`decks/${smokeDeck.slug}/categories/${categoryId}`, {
        data: { visibility: 'public' },
      })
    ).status(),
  ).toBe(200);
  const item = await api.post(`decks/${smokeDeck.slug}/items`, {
    data: { type: 'text', title: 'Redir card', body: 'Redir body', categoryIds: [categoryId] },
  });
  expect(item.status()).toBe(201);
  const { id: itemId } = (await item.json()) as { id: string };
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );

  // Before the domain is active nothing redirects.
  const before = await anon.get(`${stack.webUrl}/p/${smokeDeck.slug}/i/${itemId}`, {
    maxRedirects: 0,
  });
  expect(before.status()).toBe(200);

  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  const hostPort = new URL(hostUrl(hostname)).host;
  const pagePath = `/p/${smokeDeck.slug}/i/${itemId}`;
  const moved = await anon.get(`${stack.webUrl}${pagePath}`, { maxRedirects: 0 });
  expect(moved.status()).toBe(301);
  expect(moved.headers()['cache-control']).toBe('private, max-age=86400');
  expect(new URL(moved.headers()['location']!).host).toBe(hostPort);

  const shared = await anon.get(`${stack.webUrl}/s/${itemId}`, { maxRedirects: 0 });
  expect(shared.status()).toBe(302);
  expect(shared.headers()['cache-control']).toBe('no-store');
  expect(new URL(shared.headers()['location']!).host).toBe(hostPort);

  const stranger = await browser.newContext();
  const owner = await browser.newContext();
  const joiner = await browser.newContext();
  try {
    const s = await stranger.newPage();
    const page = await s.goto(`${stack.webUrl}${pagePath}`);
    expect(new URL(s.url()).host).toBe(hostPort);
    expect(page?.status()).toBe(200);
    expect(page?.request().redirectedFrom()?.redirectedFrom()).toBeNull();
    await expect(s.getByText('Redir body').first()).toBeVisible();
    const share = await s.goto(`${stack.webUrl}/s/${itemId}`);
    expect(new URL(s.url()).host).toBe(hostPort);
    expect(share?.status()).toBeLessThan(400);

    // The owner works on the host (main refuses deck actions): invites name the host.
    const handoff = await api.post(`decks/${smokeDeck.id}/handoff`, { data: {} });
    const { url } = (await handoff.json()) as { url: string };
    const o = await owner.newPage();
    await o.goto(url);
    await expect
      .poll(async () => o.evaluate(async () => (await fetch('/api/me')).status))
      .toBe(200);
    const post = (path: string, body: object) =>
      o.evaluate(
        async ([p, b]) => {
          const res = await fetch(`/api${p as string}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(b),
          });
          return { status: res.status, body: await res.json() };
        },
        [path, body] as const,
      );
    const link = await post(`/decks/${smokeDeck.id}/invite-links`, {
      name: 'Redir',
      role: 'reader',
    });
    expect(link.status).toBe(201);
    const linkUrl = new URL((link.body as { url: string }).url);
    expect(linkUrl.host).toBe(hostPort);

    // The same link on the main host redirects, never cached.
    const oldInvite = await anon.get(`${stack.webUrl}/s/invite${linkUrl.search}`, {
      maxRedirects: 0,
    });
    expect(oldInvite.status()).toBe(302);
    expect(oldInvite.headers()['cache-control']).toBe('no-store');
    expect(new URL(oldInvite.headers()['location']!).host).toBe(hostPort);

    const email = `redir-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
    const invite = await post(`/decks/${smokeDeck.id}/invites`, { email, role: 'reader' });
    expect(invite.status).toBe(201);
    const callback = await waitForCallbackLink(stack.mailboxUrl, email);
    expect(new URL(callback).host, 'the invite mail names the deck host').toBe(hostPort);
    const j = await joiner.newPage();
    await j.goto(callback);
    expect(new URL(j.url()).host).toBe(hostPort);
    await expect
      .poll(async () => j.evaluate(async () => (await fetch('/api/me')).status))
      .toBe(200);
    const me = await j.evaluate(async () => (await fetch('/api/me')).json());
    expect(me.decks.map((d: { slug: string }) => d.slug)).toEqual([smokeDeck.slug]);

    // A main-domain session opening /d/<slug> lands on the host.
    const main = await user.page();
    await main.goto(`${stack.webUrl}/d/${smokeDeck.slug}`);
    await main.waitForURL((u) => u.hostname === hostname);
  } finally {
    await stranger.close();
    await owner.close();
    await joiner.close();
  }
});
