import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '../../fixtures/identity';
import { forRecipient, type MailSummary } from '../../lib/mailbox';
import { stack, webUrl } from '../../lib/stack';

const mailCount = async (address: string): Promise<number> => {
  const res = await fetch(
    `${stack.mailboxUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
  );
  const { messages } = (await res.json()) as { messages?: MailSummary[] };
  return forRecipient(messages ?? [], address).length;
};

/** 060 Story 2: a member who owns no shared deck downloads their data, deletes the account, and leaves a placeholder behind. */
test('deleting the account keeps the card as "Member" and ends every session @smoke', async ({
  page,
  smokeDeck,
  member,
  anon,
  browser,
}) => {
  // The fixture user owns the deck (B); the member (A) is an editor with no deck of their own to hand over.
  const a = await member(smokeDeck, 'editor');
  const title = `Left behind ${randomUUID().slice(0, 8)}`;
  const created = await a.api.post(`decks/${smokeDeck.slug}/items`, {
    data: { type: 'text', title, body: 'x' },
  });
  expect(created.status(), 'A writes a card').toBe(201);

  // A session from before the deletion, in its own browser context.
  const oldContext = await browser.newContext({
    baseURL: stack.webUrl,
    storageState: await a.api.storageState(),
  });
  const oldPage = await oldContext.newPage();
  await oldPage.goto(webUrl('/settings/profile'));
  await expect(oldPage.getByRole('button', { name: 'Download my data' })).toBeVisible();

  const aPage = await a.page();
  await aPage.goto(webUrl('/settings/profile'));
  const download = aPage.waitForEvent('download');
  await aPage.getByRole('button', { name: 'Download my data' }).click();
  const doc = JSON.parse(await readFile(await (await download).path(), 'utf8')) as {
    format: string;
  };
  expect(doc.format).toBe('gobbit-account-export');

  await aPage.getByRole('link', { name: 'Delete my account' }).click();
  await expect(aPage).toHaveURL(/\/settings\/delete$/);
  // No owned shared deck: nothing waits or goes offline, so there is no "I understand" switch.
  await expect(aPage.getByText('I understand what happens to these decks')).toHaveCount(0);
  await aPage.getByRole('button', { name: 'Delete my account' }).click();
  await aPage.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(aPage).toHaveURL(/\/(sign-in|welcome)/);
  const before = await mailCount(a.email);

  // B (the fixture user) still sees the card, credited to the placeholder.
  await page.goto(webUrl(`/d/${smokeDeck.slug}`));
  const card = page.getByRole('article').filter({ hasText: title });
  await expect(card.getByRole('img', { name: 'Added by Member' })).toBeVisible();

  // A's old session is dead.
  await oldPage.goto(webUrl('/settings/profile'));
  await expect(oldPage).toHaveURL(/\/sign-in/);
  await oldContext.close();

  // A sign-in request answers as usual and sends nothing.
  const req = await anon.post('auth/magic-link', { data: { email: a.email } });
  expect(req.status()).toBe(200);
  await new Promise((r) => setTimeout(r, 2000));
  expect(await mailCount(a.email)).toBe(before);
});
