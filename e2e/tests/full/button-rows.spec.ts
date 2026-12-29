import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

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

  const shape = () =>
    buttons.evaluateAll((all) => {
      const boxes = all.map((button) => button.getBoundingClientRect());
      const same = (values: number[]) => Math.max(...values) - Math.min(...values) <= 1;
      if (!same(boxes.map((b) => b.width))) return 'uneven';
      if (same(boxes.map((b) => b.top))) return 'row';
      return same(boxes.map((b) => b.left)) ? 'column' : 'wrapped';
    });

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
