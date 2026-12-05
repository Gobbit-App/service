import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { latestMessage } from '../../lib/mailbox';
import { stack } from '../../lib/stack';

test('a new person registers with Google, answers consent, lands on their personal deck, with no mail @smoke', async ({
  browser,
}) => {
  const email = `smoke-${randomUUID().slice(0, 8)}@example.test`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const page = await context.newPage();
    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'Continue with Google' }).click();
    await page.waitForURL((u) => u.origin !== stack.webUrl);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForURL((u) => u.origin === stack.webUrl);

    const wall = page.getByRole('dialog', { name: 'Help improve Gobbit?' });
    await expect(wall).toBeVisible();
    await wall.getByRole('button', { name: 'No thanks' }).click();
    await expect(wall).toHaveCount(0);

    await expect(page).toHaveURL(/\/d\/me$/);
    await expect(page.getByRole('banner')).toBeVisible();
    const me = await page.request.get(`${stack.apiUrl}/me`);
    expect(me.status()).toBe(200);
    expect(await latestMessage(stack.mailboxUrl, email)).toBeNull();
  } finally {
    await context.close();
  }
});
