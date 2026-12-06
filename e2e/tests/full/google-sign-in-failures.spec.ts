import { randomUUID } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import { test, expect } from '../../fixtures/identity';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';

/** 058 US5: a failed Google sign-in lands on /auth/error with the reason and leaves no session. */
async function openStandIn(browser: Browser) {
  const context = await browser.newContext({ baseURL: stack.webUrl });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.waitForURL((u) => u.origin !== stack.webUrl);
  return { context, page };
}

async function expectNoSession(page: Page) {
  expect((await page.request.get(`${stack.apiUrl}/me`)).status()).toBe(401);
}

const address = () => `g-fail-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;

test('cancelling at Google shows the cancelled message @full', async ({ browser }) => {
  const { context, page } = await openStandIn(browser);
  try {
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.waitForURL((u) => u.origin === stack.webUrl);
    await expect(page).toHaveURL(/\/auth\/error/);
    await expect(page.getByRole('alert')).toContainText('You cancelled the Google sign-in');
    await expect(page.getByRole('alert')).toContainText('use an email link');
    await expectNoSession(page);
  } finally {
    await context.close();
  }
});

test('an address Google has not verified is refused @full', async ({ browser }) => {
  const { context, page } = await openStandIn(browser);
  try {
    await page.getByLabel('Email', { exact: true }).fill(address());
    await page.getByLabel('Email not verified').check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForURL((u) => u.origin === stack.webUrl);
    await expect(page).toHaveURL(/\/auth\/error/);
    await expect(page.getByRole('alert')).toContainText("Google hasn't verified that address");
    await expectNoSession(page);
  } finally {
    await context.close();
  }
});

test('replaying a used callback URL does not complete @full', async ({ browser }) => {
  const { context, page } = await openStandIn(browser);
  let callback = '';
  try {
    page.on('request', (r) => {
      if (/[?&]code=/.test(r.url()) && new URL(r.url()).origin === stack.webUrl) callback = r.url();
    });
    await page.getByLabel('Email', { exact: true }).fill(address());
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForURL((u) => u.origin === stack.webUrl);
    expect(callback, 'captured callback URL').not.toBe('');
    expect((await page.request.get(`${stack.apiUrl}/me`)).status()).toBe(200);
  } finally {
    await context.close();
  }

  const replay = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const again = await replay.newPage();
    await again.goto(callback);
    await expect(again).toHaveURL(/\/auth\/error/);
    await expect(again.getByRole('alert')).toContainText("Google sign-in didn't complete");
    await expectNoSession(again);
  } finally {
    await replay.close();
  }
});
