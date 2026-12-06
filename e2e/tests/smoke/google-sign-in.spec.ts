import type { Browser, Page } from '@playwright/test';
import { test, expect, createIdentity } from '../../fixtures/identity';
import { latestMessage } from '../../lib/mailbox';
import { stack } from '../../lib/stack';

async function signInWithGoogle(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: stack.webUrl });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.waitForURL((u) => u.origin !== stack.webUrl);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForURL((u) => u.origin === stack.webUrl);
  return page;
}

test('a member signs in with Google as the same account, with no mail, from two browsers @smoke', async ({
  playwright,
  browser,
}) => {
  const member = await createIdentity(playwright, browser, 'google');
  const mailBefore = (await latestMessage(stack.mailboxUrl, member.email))?.ID;
  const out = await member.api.post('auth/logout');
  expect(out.status(), 'sign out').toBe(204);
  await member.context.close();

  const pages: Page[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const page = await signInWithGoogle(browser, member.email);
      pages.push(page);
      await page.goto('/d/me');
      await expect(page).toHaveURL(/\/d\/me$/);
      await expect(page.getByRole('banner')).toBeVisible();
      const me = await page.request.get(`${stack.apiUrl}/me`);
      expect(((await me.json()) as { user: { id: string } }).user.id).toBe(member.userId);
    }
    expect((await latestMessage(stack.mailboxUrl, member.email))?.ID).toBe(mailBefore);
  } finally {
    await Promise.all(pages.map((p) => p.context().close()));
    await member.api.dispose();
  }
});
