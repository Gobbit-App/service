import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  test,
  expect,
  adminApiContext,
  newApiContext,
  signInByMagicLink,
} from '../../fixtures/identity';
import { waitForCallbackLink, waitForSetPasswordLink } from '../../lib/mailbox';
import { appCodes, setUpApp } from '../../lib/second-step';
import { stack } from '../../lib/stack';
import { ADMIN_EMAIL } from '../../lib/stack-config';

const SETTINGS = '/settings/second-step';
const PASSWORD = 'e2e only: long enough';
const REMEMBER = 'Remember this device for 14 days';
const CODE_FIELD = 'Code from your app or a recovery code';

// These set the methods up themselves.
test.use({ secondStep: false });

/**
 * Asks for a mail link from the browser's own jar and follows it, so the device cookie counts.
 * `used` collects the links: until the new mail lands, the newest one may be the last one.
 */
async function signInByMail(page: Page, email: string, next: string, used: string[]) {
  const asked = await page.request.post('/api/auth/magic-link', {
    data: { email, next },
    headers: { Origin: stack.webUrl },
  });
  expect(asked.status()).toBe(200);
  const link = await waitForCallbackLink(stack.mailboxUrl, email, { skip: used });
  used.push(link);
  await page.goto(link);
}

async function signOut(page: Page) {
  await page.goto('/settings/profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(async () => (await page.request.get('/api/me')).status()).toBe(401);
}

const at = (page: Page, path: string) => expect(page).toHaveURL((url) => url.pathname === path);

async function asked(page: Page, next: string) {
  await at(page, '/second-step');
  expect(new URL(page.url()).searchParams.get('next')).toBe(next);
  await expect(page.getByRole('heading', { name: 'Second step' })).toBeVisible();
}

async function enterCode(page: Page, code: string) {
  await page.getByLabel(CODE_FIELD).fill(code);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withRules(['button-name', 'link-name', 'label', 'color-contrast', 'aria-allowed-attr'])
    .analyze();
  expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
}

test('a passkey is set up in the settings and passes the second step @full', async ({ user }) => {
  test.setTimeout(45_000);
  const page = await user.page();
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

  await page.goto(SETTINGS);
  const passkeys = page.getByRole('region', { name: 'Passkeys' });
  await passkeys.getByRole('button', { name: 'Add a passkey' }).click();
  await expect(passkeys.getByText('Passkey 1')).toBeVisible();
  await page.getByRole('button', { name: 'I saved them' }).click();
  await expect(page.getByText('10 codes left.')).toBeVisible();
  await expectAccessible(page);

  await signOut(page);
  await signInByMail(page, user.email, SETTINGS, []);
  await asked(page, SETTINGS);
  const use = page.getByRole('button', { name: 'Use a passkey' });
  await expect(use).toBeVisible();
  await expectAccessible(page);
  await use.click();
  await at(page, SETTINGS);
  await expect(passkeys.getByText('Last used')).toBeVisible();
});

test('a recovery code signs in, and the authenticator app is replaced @full', async ({
  user,
  browser,
}) => {
  test.setTimeout(60_000);
  const { recoveryCodes } = await setUpApp(user.api);
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    const used: string[] = [];
    await signInByMail(page, user.email, SETTINGS, used);
    await asked(page, SETTINGS);
    await enterCode(page, recoveryCodes[0]!);
    await at(page, SETTINGS);
    await expect(page.getByText('9 codes left.')).toBeVisible();

    const app = page.getByRole('region', { name: 'Authenticator app' });
    await app.getByRole('button', { name: 'Remove authenticator app' }).click();
    const sheet = page.getByRole('dialog', { name: 'Remove the authenticator app?' });
    await sheet.getByRole('button', { name: 'Remove', exact: true }).click();
    await app.getByRole('button', { name: 'Set up app' }).click();
    const code = appCodes(await app.locator('.token-secret__value').innerText());
    await app.getByLabel('Code from your app').fill(await code());
    await app.getByRole('button', { name: 'Turn on' }).click();
    await page.getByRole('button', { name: 'I saved them' }).click();
    await expect(page.getByText('10 codes left.')).toBeVisible();

    await signOut(page);
    await signInByMail(page, user.email, SETTINGS, used);
    await asked(page, SETTINGS);
    await enterCode(page, await code());
    await at(page, SETTINGS);
  } finally {
    await context.close();
  }
});

test('a remembered device is not asked until it is forgotten @full', async ({ user, browser }) => {
  test.setTimeout(90_000);
  const { code } = await setUpApp(user.api);
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    const used: string[] = [];
    await signInByMail(page, user.email, SETTINGS, used);
    await asked(page, SETTINGS);
    await expectAccessible(page);
    const remember = page.getByLabel(REMEMBER);
    await expect(remember).not.toBeChecked();
    await remember.check();
    await enterCode(page, await code());
    await at(page, SETTINGS);

    await signOut(page);
    await signInByMail(page, user.email, SETTINGS, used);
    await at(page, SETTINGS);
    const devices = page.getByRole('region', { name: 'Remembered devices' });
    await expect(devices).toContainText('1 device is not asked for the second step');
    await devices.getByRole('button', { name: 'Forget remembered devices' }).click();
    await expect(devices).toHaveCount(0);

    await signOut(page);
    await signInByMail(page, user.email, SETTINGS, used);
    await asked(page, SETTINGS);
  } finally {
    await context.close();
  }
});

test('a password sign-in keeps the destination through the second step @full', async ({
  playwright,
  browser,
  user,
  smokeDeck,
}) => {
  test.setTimeout(60_000);
  // Setting a password ends every session, so it comes before the app.
  const mail = await newApiContext(playwright);
  try {
    const sent = await mail.post('auth/magic-link', {
      data: { email: user.email, setPassword: true },
    });
    expect(sent.status()).toBe(200);
    const link = new URL(await waitForSetPasswordLink(stack.mailboxUrl, user.email));
    const token = new URLSearchParams(link.hash.slice(1)).get('t');
    const set = await mail.post('auth/password', {
      data: { token, email: user.email, password: PASSWORD },
    });
    expect(set.status()).toBe(200);
  } finally {
    await mail.dispose();
  }
  // Setting the password ended `user.api`, so sign in again.
  const { api } = await signInByMagicLink(playwright, user.email);
  const title = 'Behind the second step';
  const made = await api.post(`decks/${smokeDeck.slug}/items`, {
    data: { type: 'text', title, body: 'x' },
  });
  expect(made.status()).toBe(201);
  const card = (await made.json()) as { id: string };
  const { code } = await setUpApp(api);
  await api.dispose();

  const path = `/i/${card.id}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    await page.goto(path);
    await at(page, '/sign-in');
    await page.getByRole('button', { name: 'Use a password' }).click();
    await page.getByLabel('Email or username').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await asked(page, path);
    await enterCode(page, await code());
    await at(page, path);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  } finally {
    await context.close();
  }
});

// Nothing is sent: the shared administrator's sessions and methods stay as they are.
test('the second step reset screen is accessible @full', async ({ playwright, browser }) => {
  const api = await adminApiContext(playwright, ADMIN_EMAIL);
  // Answers the consent wall, which would cover the screen.
  await api.put('me/analytics-consent', { data: { value: 'declined', source: 'settings' } });
  const context = await browser.newContext({
    baseURL: stack.webUrl,
    storageState: await api.storageState(),
  });
  try {
    const page = await context.newPage();
    await page.goto('/admin/second-step');
    await page.getByLabel('Email address').fill('someone@example.test');
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Reset second step' }).click();
    await expect(page.getByRole('dialog', { name: 'Reset the second step?' })).toBeVisible();
    await expectAccessible(page);
  } finally {
    await context.close();
    await api.dispose();
  }
});
