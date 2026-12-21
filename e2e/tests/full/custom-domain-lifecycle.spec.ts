import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import {
  adminApi,
  assignActiveDomain,
  fakeCloudflare,
  hostUrl,
  signInOnHost,
} from '../../lib/custom-domain';

/** FR-005/FR-021 (@full): a failed domain ends sessions and links, only an admin restore revives it, removal is 421. */
test('@full - failure ends host sessions and links; check never revives; restore needs a new sign-in; removal answers 421', async ({
  playwright,
  browser,
  api,
  smokeDeck,
  member,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const reader = await member(smokeDeck, 'reader');
  const admin = await adminApi(playwright);
  const { id } = await assignActiveDomain(admin, smokeDeck.id, hostname);
  const meOnHost = (p: import('@playwright/test').Page) =>
    p.evaluate(async () => (await fetch('/api/me')).status);

  // The owner acts on the host (main refuses deck actions now) to make an invite link.
  const handoff = await api.post(`decks/${smokeDeck.id}/handoff`, { data: {} });
  const { url } = (await handoff.json()) as { url: string };
  const ownerContext = await browser.newContext();
  const memberContext = await browser.newContext();
  const stranger = await browser.newContext();
  try {
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto(url);
    await expect.poll(() => meOnHost(ownerPage)).toBe(200);
    const link = await ownerPage.evaluate(async (deckId) => {
      const res = await fetch(`/api/decks/${deckId}/invite-links`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Lifecycle', role: 'reader' }),
      });
      return { status: res.status, body: (await res.json()) as { url: string } };
    }, smokeDeck.id);
    expect(link.status).toBe(201);
    const token = new URL(link.body.url).searchParams.get('t')!;
    const previewState = (p: import('@playwright/test').Page) =>
      p.evaluate(
        async (t) =>
          (
            (await (await fetch(`/api/invites/preview?t=${encodeURIComponent(t)}`)).json()) as {
              state: string;
            }
          ).state,
        token,
      );
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(hostUrl(hostname, '/sign-in'));
    expect(await previewState(strangerPage)).toBe('waiting');

    const page = await memberContext.newPage();
    await signInOnHost(page, hostname, reader.email);
    expect(await meOnHost(page)).toBe(200);

    // Moved: "Check now" fails the domain; sessions end and the host shows "not connected".
    await fakeCloudflare(hostname, { status: 'moved' });
    const failed = await admin.post(`admin/domains/${id}/check`);
    expect(((await failed.json()) as { status: string }).status).toBe('failed');
    const gone = await memberContext.newPage();
    const res = await gone.goto(hostUrl(hostname));
    expect(res?.status()).toBe(503);
    await expect(gone.getByRole('heading', { name: 'Not connected' })).toBeVisible();

    // Back to active at the provider: a check leaves it failed; Restore revives the host only.
    await fakeCloudflare(hostname, { status: 'active', sslStatus: 'active' });
    const again = await admin.post(`admin/domains/${id}/check`);
    expect(((await again.json()) as { status: string }).status).toBe('failed');
    const restored = await admin.post(`admin/domains/${id}/restore`);
    expect(restored.status()).toBe(200);
    expect(((await restored.json()) as { status: string }).status).toBe('active');

    await page.goto(hostUrl(hostname, '/sign-in'));
    expect(await meOnHost(page)).toBe(401);
    expect(await previewState(page)).not.toBe('waiting');
    await signInOnHost(page, hostname, reader.email);
    expect(await meOnHost(page)).toBe(200);

    // Removed: the host is unknown again.
    expect((await admin.delete(`admin/domains/${id}`)).status()).toBe(204);
    const removed = await strangerPage.goto(hostUrl(hostname));
    expect(removed?.status()).toBe(421);
  } finally {
    await ownerContext.close();
    await memberContext.close();
    await stranger.close();
    await admin.dispose();
  }
});
