import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test, expect, newApiContext } from '../../fixtures/identity';
import { waitForSetPasswordLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

const OLD = 'e2e only: the first one';
const NEW = 'e2e only: the second one';
const REFUSED =
  "That email or username and password don't match. Email yourself a link instead, or set a new password.";

/** Sets `email`'s password through the mailed link, in a cookie jar that is thrown away. */
async function givePassword(
  playwright: Parameters<typeof newApiContext>[0],
  email: string,
  password: string,
) {
  const api = await newApiContext(playwright);
  try {
    const asked = await api.post('auth/magic-link', { data: { email, setPassword: true } });
    expect(asked.status()).toBe(200);
    const link = new URL(await waitForSetPasswordLink(stack.mailboxUrl, email));
    const token = new URLSearchParams(link.hash.slice(1)).get('t');
    const set = await api.post('auth/password', { data: { token, email, password } });
    expect(set.status()).toBe(200);
  } finally {
    await api.dispose();
  }
}

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Use a password' }).click();
  await page.getByLabel('Email or username').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

const meStatus = async (page: Page) => (await page.request.get('/api/me')).status();

test('a reset from Profile signs the other browser out and retires the old password @full', async ({
  playwright,
  browser,
  newUser,
}) => {
  test.setTimeout(60_000);
  const { email } = await newUser('pw-reset');
  await givePassword(playwright, email, OLD);

  const here = await browser.newContext({ baseURL: stack.webUrl });
  const there = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await here.newPage();
    const other = await there.newPage();
    await signIn(other, email, OLD);
    await expect(other).not.toHaveURL(/\/sign-in/);
    await signIn(page, email, OLD);
    await expect(page).not.toHaveURL(/\/sign-in/);
    expect(await meStatus(other)).toBe(200);

    await page.goto('/settings/profile');
    const section = page.getByRole('region', { name: 'Password' });
    await section.getByRole('button', { name: 'Send password link' }).click();
    await expect(section.getByRole('status')).toContainText(email);

    await page.goto(await waitForSetPasswordLink(stack.mailboxUrl, email));
    await page.getByLabel('New password', { exact: true }).fill(NEW);
    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(page).toHaveURL(/\/settings\/profile$/);
    expect(await meStatus(page)).toBe(200);

    expect(await meStatus(other)).toBe(401);
    await other.goto('/settings/profile');
    await expect(other).toHaveURL(/\/sign-in/);

    await signIn(other, email, OLD);
    await expect(other.getByRole('alert')).toHaveText(REFUSED);
    await signIn(other, email, NEW);
    await expect(other).not.toHaveURL(/\/sign-in/);
  } finally {
    await here.close();
    await there.close();
  }
});

test('a member signs in with their username in any letter case @full', async ({
  playwright,
  browser,
  newUser,
}) => {
  test.setTimeout(30_000);
  const user = await newUser('pw-name');
  const username = `pw${randomUUID().slice(0, 8)}`;
  expect((await user.api.patch('me/profile', { data: { username } })).status()).toBe(200);
  await givePassword(playwright, user.email, OLD);

  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    await signIn(page, username.toUpperCase(), OLD);
    await expect(page).not.toHaveURL(/\/sign-in/);
    const me = (await (await page.request.get('/api/me')).json()) as { user: { id: string } };
    expect(me.user.id).toBe(user.userId);
  } finally {
    await context.close();
  }
});

test('a wrong password and an unknown address get the same message @full', async ({
  playwright,
  browser,
  newUser,
}) => {
  test.setTimeout(30_000);
  const { email } = await newUser('pw-wrong');
  await givePassword(playwright, email, OLD);

  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    for (const identifier of [email, `nobody-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`]) {
      await signIn(page, identifier, NEW);
      await expect(page.getByRole('alert')).toHaveText(REFUSED);
      expect(await meStatus(page)).toBe(401);
    }
  } finally {
    await context.close();
  }
});

test('a new person accepts a link invite with a password @full', async ({
  api,
  smokeDeck,
  browser,
}) => {
  test.setTimeout(45_000);
  const name = `Password link ${randomUUID().slice(0, 6)}`;
  const created = await api.post(`decks/${smokeDeck.id}/invite-links`, {
    data: { name, role: 'reader' },
  });
  expect(created.status()).toBe(201);
  const list = await api.get(`decks/${smokeDeck.id}/invite-links`);
  const { links } = (await list.json()) as { links: { name: string; url: string }[] };
  const token = new URL(links.find((l) => l.name === name)!.url).searchParams.get('t')!;

  const email = `pw-join-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    await page.goto(`/join?t=${encodeURIComponent(token)}`);
    await page.getByRole('button', { name: 'Join' }).click();
    await page.getByRole('button', { name: 'Use a password' }).click();
    await page.getByRole('button', { name: 'Set or reset password' }).click();
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Send password link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

    await page.goto(await waitForSetPasswordLink(stack.mailboxUrl, email));
    await page.getByLabel('New password', { exact: true }).fill(OLD);
    await page.getByRole('button', { name: 'Set password' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page).toHaveURL(new RegExp(`/d/${smokeDeck.slug}$`));

    const me = (await (await page.request.get('/api/me')).json()) as { user: { id: string } };
    const members = (await (await api.get(`decks/${smokeDeck.id}/members`)).json()) as {
      data: { userId: string }[];
    };
    expect(members.data.map((m) => m.userId)).toContain(me.user.id);
  } finally {
    await context.close();
  }
});
