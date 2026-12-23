import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { waitForSetPasswordLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

const PASSWORD = 'e2e only: long enough';

test('a newcomer joins with a password, signs out and signs in with it @smoke', async ({
  browser,
}) => {
  test.setTimeout(45_000);
  const address = `pw-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Use a password' }).click();
    await page.getByRole('button', { name: 'Set or reset password' }).click();
    await page.getByLabel('Email', { exact: true }).fill(address);
    await page.getByRole('button', { name: 'Send password link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

    await page.goto(await waitForSetPasswordLink(stack.mailboxUrl, address));
    await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a username' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();

    const wall = page.getByRole('dialog', { name: 'Help improve Gobbit?' });
    await wall.getByRole('button', { name: 'No thanks' }).click();
    await expect(wall).toHaveCount(0);

    await page.goto('/settings/profile');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect.poll(async () => (await page.request.get('/api/me')).status()).toBe(401);

    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Use a password' }).click();
    await page.getByLabel('Email or username').fill(address);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).not.toHaveURL(/\/sign-in/);
    await expect(page.getByRole('banner')).toBeVisible();
    expect((await page.request.get('/api/me')).status()).toBe(200);
  } finally {
    await context.close();
  }
});
