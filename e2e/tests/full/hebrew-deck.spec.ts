import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/identity';
import { latestMessage, waitForCallbackLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack, webUrl } from '../../lib/stack';

/** 054 (D502): a Hebrew deck, from the owner's invite link to the welcome, then its public page. */
const HEBREW = /[א-ת]/;

test('a Hebrew deck reads Hebrew from invite link to welcome and on its public page @full', async ({
  page,
  api,
  smokeDeck,
  browser,
}) => {
  test.setTimeout(60_000);
  await page.goto(webUrl(`/d/${smokeDeck.slug}/settings`));
  await page.getByLabel('Language').selectOption('he');
  await expect
    .poll(
      async () =>
        ((await (await api.get(`decks/${smokeDeck.slug}`)).json()) as { language: string })
          .language,
    )
    .toBe('he');

  const name = `Hebrew link ${randomUUID().slice(0, 6)}`;
  const form = page.getByRole('form', { name: 'Invite by link' });
  await form.getByLabel('Name').fill(name);
  await form.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('list', { name: 'Invite links' }).getByText(name)).toBeVisible();
  const list = await api.get(`decks/${smokeDeck.id}/invite-links`);
  const { links } = (await list.json()) as { links: { name: string; url: string }[] };
  const token = new URL(links.find((l) => l.name === name)!.url).searchParams.get('t')!;

  const address = `hebrew-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const guest = await context.newPage();
    await guest.goto(`/join?t=${encodeURIComponent(token)}`);
    await expect(guest.locator('[lang="he"][dir="rtl"]').first()).toBeVisible();
    await guest.getByRole('button', { name: 'הצטרפות' }).click();
    await guest.getByLabel('אימייל').fill(address);
    await guest.getByRole('button', { name: 'שליחת קישור כניסה' }).click();
    await expect(guest.getByRole('heading', { name: 'בדקו את תיבת הדואר' })).toBeVisible();

    const link = await waitForCallbackLink(stack.mailboxUrl, address);
    const mail = await latestMessage(stack.mailboxUrl, address);
    expect(mail!.HTML).toContain('lang="he"');
    expect(mail!.Text).toMatch(HEBREW);
    const { Subject } = (await (
      await fetch(`${stack.mailboxUrl}/api/v1/message/${mail!.ID}`)
    ).json()) as {
      Subject: string;
    };
    expect(Subject).toMatch(HEBREW);

    await guest.goto(link);
    await expect(guest).toHaveURL(new RegExp(`/d/${smokeDeck.slug}$`));
    const wall = guest.getByRole('dialog', { name: /^רוצים לעזור לנו לשפר/ });
    await expect(wall).toBeVisible();
    await wall.getByRole('button', { name: 'לא, תודה' }).click();
    const welcome = guest.getByRole('dialog', { name: /^ברוכים הבאים אל/ });
    await expect(welcome).toBeVisible();
    await expect(welcome).toHaveAttribute('dir', 'rtl');
    await expect(welcome.getByRole('button', { name: 'התחלת קריאה' })).toBeVisible();
  } finally {
    await context.close();
  }

  expect((await api.patch(`decks/${smokeDeck.slug}`, { data: { isPublic: true } })).status()).toBe(
    200,
  );
  const res = await fetch(`${stack.webUrl}/p/${smokeDeck.slug}`);
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toMatch(/<html lang="he" dir="rtl"/);
  expect(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '')).toMatch(HEBREW);
});
