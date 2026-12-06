import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

/** 058 US4: Google sign-in with a different address leaves an email invite pending and makes no account for it. */
test('a Google sign-in with another address leaves the email invite pending @full', async ({
  api,
  page,
  smokeDeck,
  browser,
}) => {
  const invited = `g-invited-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const other = `g-other-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const res = await api.post(`decks/${smokeDeck.slug}/invites`, {
    data: { email: invited, role: 'reader' },
  });
  expect(res.status()).toBe(201);

  const ctx = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const guest = await ctx.newPage();
    await guest.goto('/sign-in');
    await guest.getByRole('link', { name: 'Continue with Google' }).click();
    await guest.waitForURL((u) => u.origin !== stack.webUrl);
    await guest.getByLabel('Email', { exact: true }).fill(other);
    await guest.getByRole('button', { name: 'Continue', exact: true }).click();
    await guest.waitForURL((u) => u.origin === stack.webUrl);
    await expect(guest).toHaveURL(/\/d\/[^/]+/);
    await expect(guest).not.toHaveURL(new RegExp(`/d/${smokeDeck.slug}`));
    const me = await guest.request.get(`${stack.apiUrl}/me`);
    expect(me.status()).toBe(200);
    const { user } = (await me.json()) as { user: { id: string } };

    const members = (await (await api.get(`decks/${smokeDeck.id}/members`)).json()) as {
      data: { userId: string }[];
    };
    expect(members.data.map((m) => m.userId)).not.toContain(user.id);
  } finally {
    await ctx.close();
  }

  await page.goto(`/d/${smokeDeck.slug}/settings`);
  const list = page.getByRole('list', { name: 'Members' });
  const row = list.getByRole('listitem').filter({ hasText: invited });
  await expect(row).toBeVisible();
  await expect(row.getByRole('button', { name: /^Cancel invite/ })).toBeVisible();
  await expect(list).not.toContainText(other);
});
