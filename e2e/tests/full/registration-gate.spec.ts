import { devices, type Browser, type Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack, webUrl } from '../../lib/stack';
import { waitForCallbackLink } from '../../lib/mailbox';

const { defaultBrowserType: _ignored, ...PIXEL_7 } = devices['Pixel 7'];

async function stranger(browser: Browser, run: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext(PIXEL_7);
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

/** D222–D224 (029, `@full`; its UI links ship with 030). Runs on the open-mode e2e stack, so only cases that hold in both modes. */
test.describe('registration gate @full', () => {
  test('an unknown address gets the shared "check your inbox" message', async ({ browser }) => {
    await stranger(browser, async (page) => {
      await page.goto(webUrl('/sign-in'));
      await page.getByLabel(/email/i).fill(`gate-${Date.now().toString(36)}@${EMAIL_DOMAIN}`);
      await page.getByRole('button', { name: /sign-in link/i }).click();
      await expect(page.getByRole('status')).toContainText('Check your inbox');
    });
  });

  test('the closed error offers the waitlist and a new link', async ({ browser }) => {
    await stranger(browser, async (page) => {
      await page.goto(webUrl('/auth/error?reason=closed'));
      await expect(
        page.getByRole('heading', { name: 'Gobbit is invite-only for now' }),
      ).toBeVisible();

      await page.getByRole('link', { name: 'Join the waitlist' }).click();
      await expect(page).toHaveURL(/\/welcome$/);
      await expect(page.locator('form.join')).toBeVisible();

      await page.goto(webUrl('/auth/error?reason=closed'));
      await page.getByRole('link', { name: 'Try again' }).click();
      await expect(page).toHaveURL(/\/sign-in$/);
    });
  });

  test('sign-in links to the waitlist', async ({ browser }) => {
    await stranger(browser, async (page) => {
      await page.goto(webUrl('/sign-in'));
      await page.getByRole('link', { name: 'Join the waitlist' }).click();
      await expect(page).toHaveURL(/\/welcome$/);
    });
  });
});

/** 055 FR-007: asking for a sign-in link with a waiting deck invite signs in; the invite stays pending. */
test.describe('invited address asks for a link @full', () => {
  test('gets a sign-in mail, lands on the personal deck, invite stays pending', async ({
    api,
    page,
    smokeDeck,
    browser,
  }) => {
    const address = `asker-${Date.now().toString(36)}@${EMAIL_DOMAIN}`;
    const res = await api.post(`decks/${smokeDeck.slug}/invites`, {
      data: { email: address, role: 'reader' },
    });
    expect(res.status()).toBe(201);

    await stranger(browser, async (guest) => {
      await guest.goto(webUrl('/sign-in'));
      await guest.getByLabel(/email/i).fill(address);
      await guest.getByRole('button', { name: /sign-in link/i }).click();
      await expect(guest.getByRole('status')).toContainText('Check your inbox');
      await guest.goto(await waitForCallbackLink(stack.mailboxUrl, address));
      await guest.goto(webUrl('/d/me'));
      await expect(guest).toHaveURL(/\/d\/me$/);
    });

    await page.goto(webUrl(`/d/${smokeDeck.slug}/settings`));
    const row = page
      .getByRole('list', { name: 'Members' })
      .getByRole('listitem')
      .filter({ hasText: address });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: /^Cancel invite/ })).toBeVisible();
  });
});
