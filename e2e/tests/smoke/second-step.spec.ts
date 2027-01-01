/** 072 US3 (smoke): an owner without a method is told, sets up the app and signs in with a code. */
import { expect, test } from '../../fixtures/identity';
import { waitForCallbackLink } from '../../lib/mailbox';
import { appCodes } from '../../lib/second-step';
import { stack } from '../../lib/stack';

const NOTICE = 'Deck tools are off until you set up a second step.';

test.use({ secondStep: false });

test('an owner sets up the app from the notice and signs in with a code @smoke', async ({
  user,
  api,
  smokeDeck,
}) => {
  test.setTimeout(45_000);
  const title = 'Behind the second step';
  const made = await api.post(`decks/${smokeDeck.slug}/items`, {
    data: { type: 'text', title, body: 'x' },
  });
  expect(made.status(), 'create card').toBe(201);
  const card = (await made.json()) as { id: string };

  const page = await user.page();
  const deck = `/d/${smokeDeck.slug}`;
  await page.goto(deck);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await page.getByRole('link', { name: 'Set up', exact: true }).click();

  const app = page.getByRole('region', { name: 'Authenticator app' });
  await app.getByRole('button', { name: 'Set up app' }).click();
  const code = appCodes(await app.locator('.token-secret__value').innerText());
  await app.getByLabel('Code from your app').fill(await code());
  await app.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('button', { name: 'I saved them' }).click();

  await expect(page).toHaveURL((url) => url.pathname === deck);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await page.goto(`${deck}/settings`);
  await expect(page.getByRole('form', { name: 'Invite someone' })).toBeVisible();

  await page.goto('/settings/profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(async () => (await page.request.get('/api/me')).status()).toBe(401);

  const path = `/i/${card.id}`;
  await page.goto(path);
  await expect(page).toHaveURL((url) => url.pathname === '/sign-in');
  await page.getByLabel('Email').fill(user.email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await page.goto(await waitForCallbackLink(stack.mailboxUrl, user.email));

  await expect(page).toHaveURL((url) => url.pathname === '/second-step');
  await page.getByLabel('Code from your app or a recovery code').fill(await code());
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});
