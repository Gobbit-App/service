import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { stack, webUrl } from '../../lib/stack';
import { waitForCallbackLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';

/** 046: a username unique per run (lowercase letters and digits only). */
const smokeUsername = (): string => `smoke${randomUUID().replace(/-/g, '').slice(0, 10)}`;

test('a new deck lists only its implicit owner @smoke', async ({ api, smokeDeck }) => {
  const res = await api.get(`decks/${smokeDeck.slug}/members`);
  expect(res.status()).toBe(200);
  const { data } = await res.json();
  expect(data).toHaveLength(1);
  expect(data[0]).toMatchObject({ role: 'owner', implicit: true });
});

test('inviting a reader creates a pending membership @smoke', async ({ api, smokeDeck }) => {
  const email = `invitee-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const res = await api.post(`decks/${smokeDeck.slug}/invites`, {
    data: { email, role: 'reader' },
  });
  expect(res.status()).toBe(201);
  const { member } = await res.json();
  expect(member).toMatchObject({ email, role: 'reader', acceptedAt: null });
});

test('an anonymous request for a deck is 401 @smoke', async ({ anon, smokeDeck }) => {
  expect((await anon.get(`decks/${smokeDeck.slug}`)).status()).toBe(401);
});

/** 046 Story 7: the invite form previews a member by username (D424) without showing an email. */
test('the invite form previews a member by username, with no email @smoke', async ({
  page,
  smokeDeck,
  newUser,
}) => {
  const username = smokeUsername();
  const invitee = await newUser('invitee');
  expect((await invitee.api.patch('me/profile', { data: { username } })).status()).toBe(200);

  await page.goto(webUrl(`/d/${smokeDeck.slug}/settings`));
  const invite = page.getByRole('form', { name: 'Invite someone' });
  await invite.getByLabel('Email or username').fill(username);
  await expect(invite.getByRole('img', { name: `Added by ${username}` })).toBeVisible();
  await expect(invite.getByText(`@${username}`)).toBeVisible();
  expect(await invite.innerHTML()).not.toContain(invitee.email);
});

/** 046 Story 7: invite by username lands, and the member list shows no email. */
test('inviting by username adds the member without their email @smoke', async ({
  page,
  smokeDeck,
  newUser,
}) => {
  const username = smokeUsername();
  const invitee = await newUser('invitee');
  expect((await invitee.api.patch('me/profile', { data: { username } })).status()).toBe(200);

  await page.goto(webUrl(`/d/${smokeDeck.slug}/settings`));
  const invite = page.getByRole('form', { name: 'Invite someone' });
  await invite.getByLabel('Email or username').fill(username);
  await expect(invite.getByRole('img', { name: `Added by ${username}` })).toBeVisible();
  await invite.getByRole('button', { name: 'Send invite' }).click();
  await expect(invite.getByRole('status')).toContainText(`Invite sent to ${username}`);

  const row = page
    .getByRole('list', { name: 'Members' })
    .getByRole('listitem')
    .filter({ hasText: `@${username}` });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText(/[^@\s]+@[^@\s]+\.[^@\s]+/);
});

/** 055: an address with no account is invited by mail; opening it registers, accepts and welcomes; a cancelled invite reads as gone. */
test('a fresh address is invited by mail, and a cancelled invite is gone @smoke', async ({
  page,
  api,
  smokeDeck,
  browser,
}) => {
  const inviterName = `ruth${randomUUID().slice(0, 6)}`;
  expect((await api.patch('me/profile', { data: { username: inviterName } })).status()).toBe(200);
  const fresh = (tag: string): string => `${tag}-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const [address, cancelled] = [fresh('invited'), fresh('cancelled')];
  for (const email of [address, cancelled]) {
    const res = await api.post(`decks/${smokeDeck.slug}/invites`, {
      data: { email, role: 'reader' },
    });
    expect(res.status()).toBe(201);
  }

  await page.goto(webUrl(`/d/${smokeDeck.slug}/settings`));
  const members = page.getByRole('list', { name: 'Members' });
  const row = (email: string) => members.getByRole('listitem').filter({ hasText: email });
  await expect(row(address)).toBeVisible();

  await row(cancelled)
    .getByRole('button', { name: /^Cancel invite/ })
    .click();
  await row(cancelled).getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(row(cancelled)).toHaveCount(0);

  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const guest = await context.newPage();
    await guest.goto(await waitForCallbackLink(stack.mailboxUrl, address));
    await expect(guest).toHaveURL(new RegExp(`/d/${smokeDeck.slug}$`));
    const wall = guest.getByRole('dialog', { name: 'Help improve Gobbit?' });
    const welcome = guest.getByRole('dialog', { name: /^Welcome to/ });
    await expect(wall).toBeVisible();
    await wall.getByRole('button', { name: 'No thanks' }).click();
    await expect(welcome).toContainText(`${inviterName} invited you`);

    await guest.goto(await waitForCallbackLink(stack.mailboxUrl, cancelled));
    await expect(
      guest.getByRole('heading', { name: 'That invite is no longer valid' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
