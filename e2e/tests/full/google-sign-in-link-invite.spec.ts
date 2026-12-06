import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/identity';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

async function continueWithGoogle(page: Page, email: string) {
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.waitForURL((u) => u.origin !== stack.webUrl);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForURL((u) => u.origin === stack.webUrl);
}

/** 058 US4: a link invite opened through Google joins once; a second stranger gets an account only. */
test('a link invite joins a stranger through Google once @full', async ({
  api,
  smokeDeck,
  browser,
}) => {
  const name = `Google link ${randomUUID().slice(0, 6)}`;
  const created = await api.post(`decks/${smokeDeck.id}/invite-links`, {
    data: { name, role: 'reader' },
  });
  expect(created.status()).toBe(201);
  const list = await api.get(`decks/${smokeDeck.id}/invite-links`);
  const { links } = (await list.json()) as { links: { name: string; url: string }[] };
  const { url } = links.find((l) => l.name === name)!;
  const token = new URL(url).searchParams.get('t')!;

  const memberIds = async () =>
    (
      (await (await api.get(`decks/${smokeDeck.id}/members`)).json()) as {
        data: { userId: string }[];
      }
    ).data.map((m) => m.userId);
  const before = (await memberIds()).length;

  const first = await browser.newContext({ baseURL: stack.webUrl });
  const second = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const guest = await first.newPage();
    await guest.goto(`/join?t=${encodeURIComponent(token)}`);
    await guest.getByRole('button', { name: 'Join' }).click();
    await continueWithGoogle(guest, `g-join-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`);
    await expect(guest).toHaveURL(new RegExp(`/d/${smokeDeck.slug}$`));
    const joined = (await (await guest.request.get(`${stack.apiUrl}/me`)).json()) as {
      user: { id: string };
    };
    expect(await memberIds()).toContain(joined.user.id);
    expect(await memberIds()).toHaveLength(before + 1);

    const other = await second.newPage();
    await other.goto(`/join?t=${encodeURIComponent(token)}`);
    await expect(other.getByText(/already been used/i)).toBeVisible();
    await expect(other.getByRole('button', { name: 'Join' })).toHaveCount(0);
    await other.goto('/sign-in');
    await continueWithGoogle(other, `g-late-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`);
    const me = await other.request.get(`${stack.apiUrl}/me`);
    expect(me.status()).toBe(200);
    const late = (await me.json()) as { user: { id: string } };
    expect(await memberIds()).not.toContain(late.user.id);
    expect(await memberIds()).toHaveLength(before + 1);
  } finally {
    await first.close();
    await second.close();
  }
});
