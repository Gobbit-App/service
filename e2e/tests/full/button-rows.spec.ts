import type { Locator } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

const shapeOf = (buttons: Locator) =>
  buttons.evaluateAll((all) => {
    const boxes = all.map((button) => button.getBoundingClientRect());
    const same = (values: number[]) => Math.max(...values) - Math.min(...values) <= 1;
    if (!same(boxes.map((b) => b.width))) return 'uneven';
    if (same(boxes.map((b) => b.top))) return 'row';
    return same(boxes.map((b) => b.left)) ? 'column' : 'wrapped';
  });

/**
 * ui-system.md §2: buttons side by side are equally wide, on one line or in one column. Only a
 * real browser can measure that; the dismiss dialog is where it went wrong.
 */
test('dialog buttons are one even row or one even column, whatever their labels @full', async ({
  page,
  api,
  webDeck,
}) => {
  const res = await api.post(`decks/${webDeck.slug}/items`, {
    data: {
      type: 'reminder',
      title: `Buttons ${webDeck.slug}`,
      payload: {
        deadline: new Date(Date.now() + 2 * 3_600_000).toISOString(),
        timeZone: 'UTC',
        showBefore: { amount: 1, unit: 'days' },
        dismiss: { mode: 'writers', userIds: [] },
      },
    },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };

  await page.goto(webUrl(`/i/${id}`));
  await page.getByRole('button', { name: 'Dismiss' }).click();
  const buttons = page.getByRole('dialog').locator('.button-row > .button');
  await expect(buttons).toHaveCount(3);
  const shape = () => shapeOf(buttons);

  for (const width of [320, 412, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(shape, `at ${width} px`).toMatch(/^(row|column)$/);
  }

  const label = buttons.first().locator('.button__label');
  const setLabel = (text: string) =>
    label.evaluate((el, value) => void (el.textContent = value), text);
  await setLabel('OK');
  const short = await shape();
  expect(short).toMatch(/^(row|column)$/);
  await setLabel('A label as long as another language could ever make it');
  await expect.poll(shape, 'after a label grows').toBe('column');
});

test('buttons beside a list text stay on one line and leave the text its width @full', async ({
  page,
  api,
}) => {
  const res = await api.post('me/ingest-tokens', { data: { label: 'My phone at home' } });
  expect(res.status()).toBe(201);

  await page.goto(webUrl('/settings'));
  await page.getByRole('button', { name: 'Revoke My phone at home' }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'My phone at home' });
  const buttons = item.locator('.button-row > .button');
  await expect(buttons).toHaveCount(2);

  for (const width of [360, 412, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => shapeOf(buttons), `at ${width} px`).toBe('row');
    const text = await item.locator('> :first-child').boundingBox();
    expect(text!.width, `text at ${width} px`).toBeGreaterThan(190);
  }
});
