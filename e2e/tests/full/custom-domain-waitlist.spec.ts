import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { latestMessage } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack } from '../../lib/stack';
import { adminApi, assignActiveDomain, hostUrl } from '../../lib/custom-domain';

/** FR-013 (@full): the deck host reads in the deck's language; waitlist mail and its link stay English on main. */
test('@full - the deck host sign-in reads Hebrew; a waitlist join there mails an English main-domain link', async ({
  playwright,
  browser,
  api,
  smokeDeck,
}) => {
  const hostname = `r${randomUUID().slice(0, 8)}.recipes.localhost`;
  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { language: 'he' } })).status()).toBe(
    200,
  );
  const admin = await adminApi(playwright);
  await assignActiveDomain(admin, smokeDeck.id, hostname);
  await admin.dispose();

  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(hostUrl(hostname, '/sign-in'));
    await expect(page.getByLabel('אימייל')).toBeVisible();
    await expect(page.getByRole('button', { name: 'שליחת קישור כניסה' })).toBeVisible();

    // The e2e stack is open, so the gate's own join is reached through the anonymous waitlist route.
    const email = `host-wait-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
    const status = await page.evaluate(
      async (address) =>
        (
          await fetch('/api/waitlist', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: address, kind: 'family' }),
          })
        ).status,
      email,
    );
    expect(status).toBe(202);

    let mail = await latestMessage(stack.mailboxUrl, email);
    for (let i = 0; !mail && i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      mail = await latestMessage(stack.mailboxUrl, email);
    }
    expect(mail, 'waitlist confirm mail').not.toBeNull();
    const link = /https?:\/\/[^\s<>"')\]]+\/waitlist\/confirm\?[^\s<>"')\]]+/.exec(mail!.Text)?.[0];
    expect(link, 'confirm link in the mail').toBeTruthy();
    expect(new URL(link!).origin).toBe(new URL(stack.webUrl).origin);
    expect(mail!.Text).not.toMatch(/[א-ת]/);
  } finally {
    await context.close();
  }
});
