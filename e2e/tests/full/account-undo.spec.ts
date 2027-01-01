import { adminApiContext, expect, passSecondStep, test } from '../../fixtures/identity';
import { latestMessage } from '../../lib/mailbox';
import { ADMIN_EMAIL } from '../../lib/stack-config';
import { stack, webUrl } from '../../lib/stack';

/** The "Reopen my account" path (`/account/reopen?t=…`) from the newest mail to `address`. */
async function reopenPath(address: string): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const msg = await latestMessage(stack.mailboxUrl, address);
    const m = msg && /\/account\/reopen\?t=[^\s<>"')\]]+/.exec(msg.Text || msg.HTML);
    if (m) return m[0].replace(/&amp;/g, '&');
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no reopen mail for ${address}`);
}

/** 060 Story 2 (@full): closing an account, undoing it from the mail, and the guards around it. */
test('reopening restores the profile, the personal deck, the co-owner seat and a solo deck @full', async ({
  user,
  api,
  smokeDeck,
  member,
}) => {
  const b = await member(smokeDeck, 'maintainer');
  const promote = await api.patch(`decks/${smokeDeck.id}/members/${b.userId}`, {
    data: { role: 'owner' },
  });
  expect(promote.status(), 'B becomes a co-owner').toBe(200);
  const profile = await api.patch('me/profile', {
    data: { username: `undo${user.userId.slice(0, 6)}` },
  });
  expect(profile.status(), 'A sets a username').toBe(200);
  const { username } = (await profile.json()) as { username: string };

  const soloSlug = `solo-${user.userId.slice(0, 8)}`;
  const solo = await api.post('decks', { data: { name: 'Solo', slug: soloSlug, kind: 'shared' } });
  expect(solo.status(), 'A makes a deck with no other member').toBe(201);

  const page = await user.page();
  await page.goto(webUrl('/settings/delete'));
  await page.getByRole('switch', { name: /I understand/ }).check();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/(sign-in|welcome)/);

  const path = await reopenPath(user.email);
  await page.goto(webUrl(path));
  await page.getByRole('button', { name: 'Reopen my account' }).click();
  await passSecondStep(page, user.email);
  // The root goes on to the personal deck.
  await expect(page).toHaveURL(webUrl('/d/me'));

  const me = await page.request.get(`${stack.apiUrl}/me`);
  expect(me.status(), 'signed in again').toBe(200);
  expect(JSON.stringify(await me.json())).toContain(username);
  const decks = (await (await page.request.get(`${stack.apiUrl}/decks`)).json()) as unknown;
  expect(JSON.stringify(decks)).toContain('personal');
  expect(JSON.stringify(decks)).toContain(smokeDeck.slug);
  expect(JSON.stringify(decks), 'the solo deck is back').toContain(soloSlug);

  // B still owns the deck; A is a co-owner again.
  const members = await b.api.get(`decks/${smokeDeck.id}/members`);
  const list = JSON.stringify(await members.json());
  expect(list).toContain(user.userId);

  // The link is single use.
  await page.goto(webUrl(path));
  await page.getByRole('button', { name: 'Reopen my account' }).click();
  await expect(page.getByRole('heading', { name: 'This account no longer exists' })).toBeVisible();
});

test('a platform admin sees the blocked message @full', async ({ playwright, browser }) => {
  const api = await adminApiContext(playwright, ADMIN_EMAIL);
  await api.put('me/analytics-consent', { data: { value: 'declined', source: 'settings' } });
  const context = await browser.newContext({
    baseURL: stack.webUrl,
    storageState: await api.storageState(),
  });
  const page = await context.newPage();
  await page.goto(webUrl('/settings/delete'));
  await expect(page.getByText(/platform admin, so your account can't be deleted/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete my account' })).toHaveCount(0);
  await context.close();
  await api.dispose();
});

test('offline, the delete button is disabled @full', async ({ page, context }) => {
  await page.goto(webUrl('/settings/delete'));
  const button = page.getByRole('button', { name: 'Delete my account' });
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  await context.setOffline(true);
  try {
    await expect(button).toHaveAttribute('aria-disabled', 'true');
  } finally {
    await context.setOffline(false);
  }
});
