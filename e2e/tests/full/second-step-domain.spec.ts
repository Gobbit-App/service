/** 072 US5 (@full): the second step on a deck's own domain. */
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import type { APIRequestContext, Page, PlaywrightWorkerArgs } from '@playwright/test';
import { test, expect, passSecondStep } from '../../fixtures/identity';
import { adminApi, assignActiveDomain, hostUrl } from '../../lib/custom-domain';
import { extractCallbackLink, latestMessage, waitForCallbackLink } from '../../lib/mailbox';
import { setUpApp } from '../../lib/second-step';
import { stack } from '../../lib/stack';

const CODE_FIELD = 'Code from your app or a recovery code';
const TO_MAIN = 'Continue on the main address';

async function giveDomain(playwright: PlaywrightWorkerArgs['playwright'], deckId: string) {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, deckId, hostname);
  await admin.dispose();
  return hostname;
}

async function makeCard(api: APIRequestContext, slug: string) {
  const title = 'Behind the second step';
  const made = await api.post(`decks/${slug}/items`, {
    data: { type: 'text', title, body: 'x' },
  });
  expect(made.status(), 'create card').toBe(201);
  return { title, id: ((await made.json()) as { id: string }).id };
}

/** Sends the mail from the open sign-in screen and follows it; never an earlier mail's link. */
async function signInHere(page: Page, email: string) {
  await expect(page.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
  const host = new URL(page.url()).hostname;
  // The newest mail may be a welcome, which has no link.
  const before = await latestMessage(stack.mailboxUrl, email);
  const earlier = before && extractCallbackLink(before.Text);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  const link = await waitForCallbackLink(stack.mailboxUrl, email, {
    skip: earlier ? [earlier] : [],
  });
  expect(new URL(link).hostname).toBe(host);
  await page.goto(link);
}

const signInUrl = (hostname: string, next: string) =>
  hostUrl(hostname, `/sign-in?next=${encodeURIComponent(next)}`);

const at = (page: Page, hostname: string, path: string) =>
  expect(page).toHaveURL((url) => url.hostname === hostname && url.pathname === path);

test('an app code passes the second step on the deck domain @full', async ({
  playwright,
  api,
  smokeDeck,
  member,
}) => {
  test.setTimeout(60_000);
  const reader = await member(smokeDeck, 'editor');
  const card = await makeCard(api, smokeDeck.slug);
  const { code } = await setUpApp(reader.api);
  const hostname = await giveDomain(playwright, smokeDeck.id);

  const page = await reader.page();
  await page.context().clearCookies();
  await page.goto(signInUrl(hostname, `/i/${card.id}`));
  await signInHere(page, reader.email);

  await at(page, hostname, '/second-step');
  await expect(page.getByRole('link', { name: TO_MAIN })).toHaveCount(0);
  await page.getByLabel(CODE_FIELD).fill(await code());
  await page.getByRole('button', { name: 'Continue' }).click();
  await at(page, hostname, `/i/${card.id}`);
  await expect(page.getByRole('heading', { name: card.title })).toBeVisible();
});

test('a passkey is used on the main address, which hands back to the card @full', async ({
  playwright,
  api,
  smokeDeck,
  member,
}) => {
  test.setTimeout(60_000);
  const mainHost = new URL(stack.webUrl).hostname;
  const reader = await member(smokeDeck, 'editor');
  const card = await makeCard(api, smokeDeck.slug);
  const path = `/i/${card.id}`;
  const page = await reader.page();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(`${stack.webUrl}/settings/second-step`);
  await page.getByRole('button', { name: 'Add a passkey' }).click();
  await page.getByRole('button', { name: 'I saved them' }).click();
  await expect(page.getByText('Passkey 1')).toBeVisible();
  const hostname = await giveDomain(playwright, smokeDeck.id);

  /** Signs in on the domain and takes the way to the main address. */
  const leaveForMain = async () => {
    await page.goto(signInUrl(hostname, path));
    await signInHere(page, reader.email);
    await at(page, hostname, '/second-step');
    await expect(page.getByText('Passkeys work only on the main address.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use a passkey' })).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page })
      .withRules(['link-name', 'label', 'color-contrast'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.getByRole('link', { name: TO_MAIN }).click();
  };
  const passOnMain = async () => {
    await at(page, mainHost, '/second-step');
    await page.getByRole('button', { name: 'Use a passkey' }).click();
    await at(page, hostname, path);
    await expect(page.getByRole('heading', { name: card.title })).toBeVisible();
  };

  // No session on the main address: signing in there keeps the way back.
  await page.context().clearCookies();
  await leaveForMain();
  await at(page, mainHost, '/sign-in');
  await signInHere(page, reader.email);
  await passOnMain();

  // A passed session on the main address is asked too, then handed back.
  await page.context().clearCookies({ domain: hostname });
  await leaveForMain();
  await passOnMain();
});

test('a code on the domain goes back to a deck page there @full', async ({
  playwright,
  user,
  smokeDeck,
}) => {
  test.setTimeout(45_000);
  const hostname = await giveDomain(playwright, smokeDeck.id);
  const page = await user.page();
  await page.context().clearCookies();
  await page.goto(signInUrl(hostname, '/settings'));
  await signInHere(page, user.email);
  await passSecondStep(page, user.email);
  await at(page, hostname, '/settings');
  await expect(page.getByRole('form', { name: 'Invite someone' })).toBeVisible();
});

test.describe('an owner without a method', () => {
  test.use({ secondStep: false });

  test('the notice on a deck domain leads to the setup on the main address @full', async ({
    playwright,
    user,
    smokeDeck,
  }) => {
    test.setTimeout(45_000);
    const hostname = await giveDomain(playwright, smokeDeck.id);
    const page = await user.page();
    await page.goto(signInUrl(hostname, '/'));
    await signInHere(page, user.email);

    await expect(
      page.getByText('Deck tools are off until you set up a second step.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Set up', exact: true }).click();
    await at(page, new URL(stack.webUrl).hostname, '/settings/second-step');
    await expect(page.getByRole('region', { name: 'Authenticator app' })).toBeVisible();
  });
});
