import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { waitForCallbackLink } from '../../lib/mailbox';
import { EMAIL_DOMAIN } from '../../lib/stack-config';
import { stack, webUrl } from '../../lib/stack';
import {
  banner,
  browseUrl,
  createCard,
  expectCurrent,
  MAIN,
  OTHER,
  seedBrowseDeck,
  settle,
  skipHint,
} from '../smoke/helpers/browse-deck';
import { swipeCategory } from '../smoke/helpers/swipe';

/** 061 (D596): a person who joins a Hebrew deck by invite reads the app in Hebrew. */
async function expectFrame(page: Page, lang: 'he' | 'en'): Promise<void> {
  const app = page.locator('.app');
  await expect(app).toHaveAttribute('lang', lang);
  await expect(app).toHaveAttribute('dir', lang === 'he' ? 'rtl' : 'ltr');
}

const hebrewCategory = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^קטגוריה: .*${name}.*בחירת קטגוריה אחרת$`) });

async function expectHebrewCategory(page: Page, cat: { name: string; slug: string }) {
  await expect(page).toHaveURL(new RegExp(`c=${cat.slug}`));
  await expect(hebrewCategory(page, cat.name)).toBeVisible();
  await settle(page);
}

test('a person invited to a Hebrew deck reads the app in Hebrew until they choose English @full', async ({
  page,
  api,
  smokeDeck,
  browser,
}) => {
  test.setTimeout(120_000);
  const deck = await seedBrowseDeck(api, smokeDeck);
  const card = { title: 'מספר השרברב', id: '' };
  card.id = await createCard(api, deck.slug, {
    title: card.title,
    body: 'הברז הראשי נמצא מתחת לכיור.',
    categoryIds: [deck.otherId],
  });

  await page.goto(webUrl(`/d/${deck.slug}/settings`));
  await page.getByLabel('Language').selectOption('he');
  await expect
    .poll(
      async () =>
        ((await (await api.get(`decks/${deck.slug}`)).json()) as { language: string }).language,
    )
    .toBe('he');
  const linkName = `Reader link ${randomUUID().slice(0, 6)}`;
  const form = page.getByRole('form', { name: 'Invite by link' });
  await form.getByLabel('Name').fill(linkName);
  await form.getByLabel('Role').selectOption('editor');
  await form.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('list', { name: 'Invite links' }).getByText(linkName)).toBeVisible();
  const list = await api.get(`decks/${smokeDeck.id}/invite-links`);
  const { links } = (await list.json()) as { links: { name: string; url: string }[] };
  const token = new URL(links.find((l) => l.name === linkName)!.url).searchParams.get('t')!;

  const address = `reader-${randomUUID().slice(0, 8)}@${EMAIL_DOMAIN}`;
  const context = await browser.newContext({ baseURL: stack.webUrl });
  try {
    const guest = await context.newPage();
    await skipHint(guest);
    const breadcrumb = guest.getByRole('navigation', { name: 'נתיב ניווט' });
    const deckBar = guest.getByRole('navigation', { name: 'פעולות הדק' });
    const back = guest.getByRole('link', { name: 'חזרה', exact: true });

    await test.step('joins through the link and lands on the Hebrew deck home', async () => {
      await guest.goto(`/join?t=${encodeURIComponent(token)}`);
      await guest.getByRole('button', { name: 'הצטרפות' }).click();
      await guest.getByLabel('אימייל').fill(address);
      await guest.getByRole('button', { name: 'שליחת קישור כניסה' }).click();
      await expect(guest.getByRole('heading', { name: 'בדקו את תיבת הדואר' })).toBeVisible();
      await guest.goto(await waitForCallbackLink(stack.mailboxUrl, address));
      await expect(guest).toHaveURL(new RegExp(`/d/${deck.slug}$`));
      await guest
        .getByRole('dialog', { name: /^עזרו לנו לשפר/ })
        .getByRole('button', { name: 'לא, תודה' })
        .click();
      const welcome = guest.getByRole('dialog', { name: /^ברוכים הבאים אל/ });
      await expect(welcome).toBeVisible();

      // Watched, not sampled: a frame that flips to left to right and back is a failure.
      await guest.evaluate(() => {
        const seen: string[] = [];
        (window as unknown as { ltrSeen: string[] }).ltrSeen = seen;
        const check = () => {
          if (document.querySelector('.app[dir="ltr"]')) seen.push('ltr');
        };
        new MutationObserver((records) => {
          for (const r of records) {
            if (r.oldValue === 'ltr' && (r.target as Element).matches('.app')) seen.push('was ltr');
          }
          check();
        }).observe(document.body, {
          subtree: true,
          childList: true,
          attributeFilter: ['dir'],
          attributeOldValue: true,
        });
        check();
      });
      await welcome.getByRole('button', { name: 'התחלת קריאה' }).click();
      await expect(welcome).toHaveCount(0);
      await expect(breadcrumb).toBeVisible();
      await expect(deckBar.getByRole('button', { name: 'תפריט' })).toBeVisible();
      await expect(deckBar.getByRole('button', { name: 'עיון' })).toBeVisible();
      await expect(guest.getByRole('article', { name: card.title })).toBeVisible();
      await expectFrame(guest, 'he');
      await settle(guest);
      // Undefined would mean the document reloaded and the watch was lost.
      expect(
        await guest.evaluate(() => (window as unknown as { ltrSeen?: string[] }).ltrSeen),
      ).toEqual([]);
    });

    await test.step('searches and opens a card in Hebrew', async () => {
      await guest.getByRole('banner').getByRole('button', { name: 'חיפוש', exact: true }).click();
      const box = guest
        .getByRole('dialog', { name: 'חיפוש' })
        .getByRole('searchbox', { name: 'חיפוש בדק הזה' });
      await box.fill('השרברב');
      await box.press('Enter');
      const results = guest.getByRole('region', { name: 'חיפוש' });
      await expect(results.getByRole('article', { name: card.title })).toBeVisible();
      await expectFrame(guest, 'he');
      await results.getByRole('link', { name: card.title }).click();
      await expect(guest).toHaveURL(new RegExp(`/i/${card.id}`));
      await expect(guest.getByRole('group', { name: 'פעולות הכרטיס' })).toBeVisible();
      await expect(back).toBeVisible();
      await expectFrame(guest, 'he');
      // The deck's Latin name still starts beside Back, not at the far end of the bar.
      const name = guest.getByRole('heading', { level: 1 }).getByText(`Smoke ${smokeDeck.slug}`);
      const gapToBack = async () => {
        const textEnd = await name.evaluate((el) => {
          const text = document.createRange();
          text.selectNodeContents(el);
          return text.getBoundingClientRect().right;
        });
        return Math.abs((await back.boundingBox())!.x - textEnd);
      };
      await expect.poll(gapToBack).toBeLessThan(24);
    });

    await test.step('a dialog from the card menu holds focus and gives it back', async () => {
      const more = guest.getByRole('button', { name: 'פעולות נוספות' });
      await more.click();
      await guest.getByRole('menuitem', { name: 'דיווח על בעיה' }).click();
      const dialog = guest.getByRole('dialog', { name: 'דיווח על בעיה' });
      await expect(dialog.getByRole('radio', { name: 'שגוי או לא עדכני' })).toBeFocused({
        timeout: 10_000,
      });
      // A native modal may hand focus to the browser itself (read here as <body>), never to the page.
      const where = () =>
        dialog.evaluate((el) => {
          const at = document.activeElement;
          if (el.contains(at)) return 'dialog';
          return at === document.body ? 'browser' : (at?.outerHTML.slice(0, 80) ?? 'none');
        });
      const press = async (key: string) => {
        await guest.keyboard.press(key);
        return where();
      };
      // Four stops: the reasons, the note, Send, Cancel. Forward to the last, then back to the first.
      for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
        expect(await press(key), `focus after ${key}`).toBe('dialog');
      }
      expect(['dialog', 'browser'], 'focus before the first stop').toContain(
        await press('Shift+Tab'),
      );
      expect(await press('Tab'), 'focus after coming back').toBe('dialog');
      // The page behind is inert, so it cannot take focus even when asked.
      await more.evaluate((el) => el.focus());
      expect(await where()).not.toContain('<');
      await guest.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(more).toBeFocused();
    });

    await test.step('the editor is English and going back is Hebrew again', async () => {
      await guest.getByRole('link', { name: 'עריכה' }).click();
      await expect(guest.getByRole('heading', { name: 'Edit card' })).toBeVisible();
      await expectFrame(guest, 'en');
      // Same document as the watch above, so this shows the watch does see a left-to-right frame.
      expect(
        await guest.evaluate(() => (window as unknown as { ltrSeen?: string[] }).ltrSeen),
      ).not.toEqual([]);
      await guest.getByRole('link', { name: 'Close' }).click();
      await expect(guest.getByRole('group', { name: 'פעולות הכרטיס' })).toBeVisible();
      await expectFrame(guest, 'he');
      await back.click();
      await expect(guest).toHaveURL(new RegExp(`/d/${deck.slug}$`));
      await expect(breadcrumb).toBeVisible();
      await expectFrame(guest, 'he');
    });

    await test.step('Browse pages categories right to left, by key and by swipe', async () => {
      await guest.goto(browseUrl(deck.slug, `c=${MAIN.slug}&i=${deck.cards[0]!.id}`));
      await expectCurrent(guest, deck.cards[0]!);
      await expectFrame(guest, 'he');
      await guest.keyboard.press('ArrowLeft');
      await expectHebrewCategory(guest, OTHER);
      await guest.keyboard.press('ArrowRight');
      await expectHebrewCategory(guest, MAIN);

      await swipeCategory(guest, 'next', 'rtl');
      await expectHebrewCategory(guest, OTHER);
      await swipeCategory(guest, 'prev', 'rtl');
      await expectHebrewCategory(guest, MAIN);

      // Before All there is nothing, and "before" is to the right.
      await guest.goto(browseUrl(deck.slug, 'c=all'));
      await expect(hebrewCategory(guest, 'הכול')).toBeVisible();
      await guest.keyboard.press('ArrowRight');
      await expect(banner(guest)).toHaveText('אין קטגוריה קודמת');
      await settle(guest);
      await expect(guest).toHaveURL(/c=all/);
    });

    await test.step('the personal deck, which is not a Hebrew deck, is Hebrew too', async () => {
      await guest.goto(webUrl(`/d/${deck.slug}`));
      await breadcrumb.getByRole('button', { name: 'החלפת דק' }).click();
      await guest.getByRole('menuitemradio', { name: 'My deck' }).click();
      await expect(guest.getByRole('heading', { name: 'My deck' })).toBeVisible();
      await expect(guest.getByRole('link', { name: 'הוספת כרטיס' })).toBeVisible();
      await expectFrame(guest, 'he');
    });

    await test.step('switches to English in Settings', async () => {
      await guest.getByRole('button', { name: 'תפריט' }).click();
      await guest.getByRole('menuitem', { name: 'הגדרות', exact: true }).click();
      await expect(guest.getByRole('heading', { name: 'הגדרות', level: 1 })).toBeVisible();
      await expectFrame(guest, 'he');
      await guest.getByRole('radio', { name: 'English' }).check();
      await expect(guest.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
      await expect(guest.getByRole('heading', { name: 'Language' })).toBeVisible();
      await expectFrame(guest, 'en');
    });
  } finally {
    await context.close();
  }

  await test.step('the owner, who reads English, reads the same deck in English', async () => {
    await page.goto(webUrl(`/d/${deck.slug}`));
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
    await expect(
      page.getByRole('banner').getByRole('button', { name: 'Search', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Deck actions' })).toBeVisible();
    await expectFrame(page, 'en');
    await page.goto(webUrl(`/i/${card.id}`));
    await expect(page.getByRole('group', { name: 'Card actions' })).toBeVisible();
    await expectFrame(page, 'en');
  });
});
