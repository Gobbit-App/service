import type { Page } from '@playwright/test';
import { photoFile, routeFakeCloudinary } from '../../fixtures/cloudinary';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/**
 * Reopening a saved card, changing its type's own fields and saving, for the types whose edit path
 * no other journey covers (text, link and event edits live in the smoke and feature specs).
 */

interface Saved {
  id: string;
  payload: Record<string, unknown>;
}

async function save(page: Page, method: 'POST' | 'PATCH'): Promise<Saved> {
  const response = page.waitForResponse(
    (res) =>
      /\/api\/(decks\/[^/]+\/)?items(\/[^/]+)?$/.test(res.url()) &&
      res.request().method() === method,
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const res = await response;
  expect(res.ok(), `${method} answered ${res.status()}`).toBe(true);
  return (await res.json()) as Saved;
}

test('a table card: cells, columns and rows are edited @full', async ({ page, webDeck }) => {
  const table = webDeck.items.find((item) => item.type === 'table')!;
  await page.goto(webUrl(`/i/${table.id}/edit`));

  await page.getByRole('button', { name: 'Remove column 5' }).click();
  await page.getByRole('button', { name: 'Remove column 4' }).click();
  await page.getByRole('button', { name: 'Move column 3 left' }).click();
  await page.getByRole('button', { name: 'Move column 1 right' }).click();
  await page.getByRole('button', { name: 'Add column' }).click();
  await page.getByLabel('Column 4 heading').fill('Cook');
  await page.getByLabel('Row 1, Cook').fill('Sam');
  await page.getByRole('button', { name: 'Remove row 2' }).click();

  const { payload } = await save(page, 'PATCH');
  expect(payload).toEqual({
    columns: ['Lunch', 'Day', 'Breakfast', 'Cook'],
    rows: [['Falafel and hummus', 'Monday', 'Porridge with fruit', 'Sam']],
  });
});

test('a calc card: fields, expression and result label are edited @full', async ({
  page,
  webDeck,
}) => {
  const calc = webDeck.items.find((item) => item.type === 'calc')!;
  await page.goto(webUrl(`/i/${calc.id}/edit`));

  await page.getByRole('button', { name: 'Add field' }).click();
  const third = page.getByRole('group', { name: 'Field 3' });
  await third.getByLabel('Key').fill('extra');
  await third.getByLabel('Label').fill('Extra');
  await third.getByLabel('Unit').fill('kg');
  await third.getByLabel('Default').fill('5');
  await page.getByRole('button', { name: 'Remove field 2' }).click();
  await page.getByLabel('Expression', { exact: true }).fill('servings * extra');
  await page.getByLabel('Result label', { exact: true }).fill('Total');
  await expect(page.getByText('Total: 20').first()).toBeVisible();

  const { payload } = await save(page, 'PATCH');
  expect(payload).toMatchObject({
    fields: [
      { key: 'servings', default: 4 },
      { key: 'extra', label: 'Extra', unit: 'kg', default: 5 },
    ],
    expression: 'servings * extra',
    resultLabel: 'Total',
  });
});

test('a reminder card: deadline and notice are edited @full', async ({ page, api, webDeck }) => {
  const res = await api.post(`decks/${webDeck.slug}/items`, {
    data: {
      type: 'reminder',
      title: `Reminder ${webDeck.slug}`,
      payload: {
        deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        timeZone: 'UTC',
        showBefore: { amount: 1, unit: 'days' },
        dismiss: { mode: 'writers', userIds: [] },
      },
    },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as Saved;

  await page.goto(webUrl(`/i/${id}/edit`));
  const next = `${new Date().getFullYear() + 1}-06-15T10:30`;
  await page.getByLabel('Deadline').fill(next);
  await page.getByLabel('Show before amount').fill('6');
  await page.getByLabel('Show before unit').selectOption('hours');
  await page.getByRole('radio', { name: 'Only me' }).check();

  const { payload } = await save(page, 'PATCH');
  expect(payload).toMatchObject({
    showBefore: { amount: 6, unit: 'hours' },
    dismiss: { mode: 'me' },
  });
  expect(payload['deadline']).toContain(`${next.slice(0, 4)}-06-15`);
  const stored = (await (await api.get(`items/${id}`)).json()) as Saved;
  expect(stored.payload).toEqual(payload);

  // Reopened the way a person does it, from the card the save lands on.
  await expect(page).toHaveURL(new RegExp(`/i/${id}$`));
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Deadline')).toHaveValue(next);
});

test('a survey card: answers and options are edited before anyone answers @full', async ({
  page,
  api,
  webDeck,
}) => {
  const res = await api.post(`decks/${webDeck.slug}/items`, {
    data: {
      type: 'survey',
      title: `Survey ${webDeck.slug}`,
      payload: {
        answers: ['Pizza', 'Falafel'],
        multi: false,
        allowOther: false,
        anonymous: true,
        deadline: null,
        noDeadline: true,
        resultsOpen: true,
      },
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as Saved;

  await page.goto(webUrl(`/i/${id}/edit`));
  await page.getByLabel('Answer 1', { exact: true }).fill('Pasta');
  await page.getByRole('button', { name: 'Add answer' }).click();
  await page.getByLabel('Answer 3', { exact: true }).fill('Soup');
  await page.getByRole('button', { name: 'Remove answer 2' }).click();
  await page.getByLabel('Allow more than one answer').check();
  await page.getByLabel('Allow Other').check();

  const { payload } = await save(page, 'PATCH');
  expect(payload).toMatchObject({ answers: ['Pasta', 'Soup'], multi: true, allowOther: true });
});

test('a media card: a saved gallery is reordered and trimmed @full', async ({ page, webDeck }) => {
  test.setTimeout(30_000);
  await routeFakeCloudinary(page, `gobbit/items/${webDeck.id}/e2e-edit`);
  await page.goto(webUrl(`/d/${webDeck.slug}/new?type=media`));
  await page.getByLabel('Title', { exact: true }).fill(`Gallery ${webDeck.slug}`);
  await page
    .getByLabel('Choose photos')
    .setInputFiles([1, 2, 3].map((n) => ({ ...photoFile, name: `photo-${n}.png` })));
  await expect(page.getByText('3 of 8 photos')).toBeVisible();
  const created = await save(page, 'POST');
  const ids = (s: Saved) => (s.payload['images'] as { publicId: string }[]).map((i) => i.publicId);
  const [first, second, third] = ids(created);

  await page.goto(webUrl(`/i/${created.id}/edit`));
  await page.getByRole('button', { name: 'Move photo 3 earlier' }).click();
  await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await expect(page.getByText('2 of 8 photos')).toBeVisible();

  const edited = await save(page, 'PATCH');
  expect(first).toBeTruthy();
  expect(ids(edited)).toEqual([third, second]);
});
