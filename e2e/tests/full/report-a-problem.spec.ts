import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/**
 * 064 report a problem (`@full`): a member's report through to the fixed notice, and the visitor
 * form on a public card. The per-address limit is int-only: the e2e stack shares one address.
 */

interface ReportedCard {
  item: { id: string };
  reports: { reason: string; note: string | null; reporter: { kind: string } }[];
}

async function openReports(api: APIRequestContext, slug: string): Promise<ReportedCard[]> {
  const res = await api.get(`decks/${slug}/reports`);
  expect(res.status(), 'list reports').toBe(200);
  return ((await res.json()) as { data: ReportedCard[] }).data;
}

test('a reader reports a card, the owner fixes it and the reader is told @full', async ({
  page,
  webDeck,
  member,
}) => {
  const card = webDeck.items.find((item) => item.type === 'text');
  if (!card) throw new Error('the web deck has no text card');
  const reader = await member(webDeck, 'reader');
  const readerPage = await reader.page();

  await readerPage.goto(webUrl(`/i/${card.id}`));
  await readerPage.getByRole('button', { name: 'More actions' }).click();
  await readerPage.getByRole('menuitem', { name: 'Report a problem' }).click();
  const sheet = readerPage.getByRole('dialog', { name: 'Report a problem' });
  await sheet.getByRole('radio', { name: 'Wrong or outdated' }).check();
  await sheet.getByRole('textbox').fill('The number is disconnected.');
  await sheet.getByRole('button', { name: 'Send' }).click();
  await expect(sheet).toBeHidden();
  await expect(readerPage.getByText("Report sent. Only the deck's curators see it.")).toBeVisible();

  await page.goto(webUrl(`/d/${webDeck.slug}`));
  await page.getByRole('link', { name: 'Review · 1' }).click();
  const reports = page.getByRole('region', { name: 'Reports' });
  await expect(reports.getByText('The number is disconnected.')).toBeVisible();
  await reports.getByRole('button', { name: `Fixed: ${card.title}` }).click();
  await expect(reports).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Review', exact: true })).toBeVisible();

  await readerPage.goto(webUrl('/notifications'));
  const notice = readerPage.getByRole('region', { name: 'Your reports' }).getByRole('link');
  await expect(notice).toContainText(card.title);
  await expect(notice).toContainText('Your report was fixed');
});

/** Public pages may raise the analytics wall at any moment after load; answer it when it blocks. */
async function declineWall(page: Page): Promise<void> {
  const no = page.getByRole('dialog').getByRole('button', { name: 'No thanks' });
  await page.addLocatorHandler(no, () => no.click());
}

test('a visitor reports a public card, and a filled honeypot stores nothing @full', async ({
  api,
  browser,
  smokeDeck,
}) => {
  // Only communal decks take visitor reports, and `smokeDeck` is a shared one.
  const slug = `${smokeDeck.slug}-public`;
  const made = await api.post('decks', { data: { name: slug, slug, kind: 'communal' } });
  expect(made.status(), 'create communal deck').toBe(201);
  const category = await api.post(`decks/${slug}/categories`, { data: { name: 'Transport' } });
  expect(category.status(), 'create category').toBe(201);
  const { id: categoryId } = (await category.json()) as { id: string };
  const opened = await api.patch(`decks/${slug}/categories/${categoryId}`, {
    data: { visibility: 'public' },
  });
  expect(opened.status(), 'make category public').toBe(200);
  const published = await api.patch(`decks/${slug}`, { data: { isPublic: true } });
  expect(published.status(), 'make deck public').toBe(200);
  const created = await api.post(`decks/${slug}/items`, {
    data: { type: 'text', title: 'Bus timetable', body: 'Line 5', categoryIds: [categoryId] },
  });
  expect(created.status(), 'create card').toBe(201);
  const { id } = (await created.json()) as { id: string };

  const visitor = await browser.newContext();
  const page = await visitor.newPage();
  await declineWall(page);
  const cardUrl = webUrl(`/p/${slug}/i/${id}`);
  const openForm = async () => {
    await page.goto(cardUrl);
    await page.getByRole('link', { name: 'Report a problem' }).click();
    await page.getByRole('radio', { name: 'Wrong or outdated' }).check();
  };
  const send = async () => {
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('It is not shown publicly.')).toBeVisible();
    await expect(page).toHaveURL(`${cardUrl}/report?sent=1`);
  };

  // The trap first: it answers like a real send, and the curators' list stays empty.
  await openForm();
  await page.locator('input[name="website"]').fill('https://spam.example.test');
  await send();
  expect(await openReports(api, slug)).toEqual([]);

  await openForm();
  await page.getByRole('textbox').fill('This is last year’s timetable.');
  await send();
  const list = await openReports(api, slug);
  expect(list.map((entry) => entry.item.id)).toEqual([id]);
  expect(list[0]?.reports).toEqual([
    expect.objectContaining({
      reason: 'wrong',
      note: 'This is last year’s timetable.',
      reporter: { kind: 'visitor' },
    }),
  ]);
  await visitor.close();
});
