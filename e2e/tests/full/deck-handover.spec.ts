import { randomUUID } from 'node:crypto';
import { addSecondStep, expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/** 060 Story 4 (@full): the owner hands a deck to a reader; only the new owner has Ownership and delete. */
test('handing a deck over moves the Ownership section and delete to the new owner @full', async ({
  user,
  api,
  member,
}) => {
  const slug = `hand-${randomUUID().slice(0, 8)}`;
  const res = await api.post('decks', { data: { name: `Hand ${slug}`, slug, kind: 'shared' } });
  expect(res.status(), 'create deck').toBe(201);
  const deck = (await res.json()) as { id: string };
  const reader = await member(deck, 'reader');
  await addSecondStep(reader); // becomes the owner below

  const page = await user.page();
  await page.goto(webUrl(`/d/${slug}/settings`));
  await expect(page.getByRole('heading', { name: 'Ownership' })).toBeVisible();
  await page.getByLabel('New owner').selectOption(reader.userId);
  await page.getByRole('button', { name: 'Hand over this deck' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click();
  await expect(page.getByRole('heading', { name: 'Ownership' })).toHaveCount(0);

  const readerPage = await reader.page();
  await readerPage.goto(webUrl(`/d/${slug}/settings`));
  await expect(readerPage.getByRole('heading', { name: 'Ownership' })).toBeVisible();

  // No deck delete screen exists: the API is the delete action.
  expect((await api.delete(`decks/${deck.id}`)).status(), 'former owner delete').toBe(403);
  expect((await reader.api.delete(`decks/${deck.id}`)).status(), 'new owner delete').toBe(204);
});
