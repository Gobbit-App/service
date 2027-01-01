import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { addSecondStep, adminApiContext, expect, test } from '../../fixtures/identity';
import { ADMIN_EMAIL } from '../../lib/stack-config';
import { stack, webUrl } from '../../lib/stack';

async function roleOf(
  api: APIRequestContext,
  deckId: string,
  userId: string,
): Promise<string | undefined> {
  const res = await api.get(`decks/${deckId}/members`);
  expect(res.status(), 'list members').toBe(200);
  const { data } = (await res.json()) as { data: { userId: string | null; role: string }[] };
  return data.find((m) => m.userId === userId)?.role;
}

/** 060 Story 3 (@full): heirs chosen on the delete screen, a deck left waiting, and the admin assigning its owner. */
test('heirs take over, a waiting deck is assigned by the admin @full', async ({
  user,
  api,
  member,
  playwright,
  browser,
}) => {
  const tag = randomUUID().slice(0, 8);
  const decks = [] as { id: string; slug: string; name: string }[];
  for (const n of [1, 2, 3]) {
    const name = `Heir ${tag} ${n}`;
    const slug = `heir-${tag}-${n}`;
    const res = await api.post('decks', { data: { name, slug, kind: 'shared' } });
    expect(res.status(), `create ${slug}`).toBe(201);
    decks.push({ id: ((await res.json()) as { id: string }).id, slug, name });
  }
  const [first, second, third] = decks as [(typeof decks)[0], (typeof decks)[0], (typeof decks)[0]];

  const b1 = await member(first, 'maintainer');
  const b2 = await member(first, 'maintainer');
  for (const b of [b1, b2]) {
    const res = await api.patch(`decks/${first.id}/members/${b.userId}`, {
      data: { role: 'owner' },
    });
    expect(res.status(), 'promote co-owner').toBe(200);
  }
  const c = await member(second, 'reader');
  const d = await member(third, 'reader');
  await Promise.all([c, d].map(addSecondStep)); // both become owners below

  const page = await user.page();
  await page.goto(webUrl('/settings/delete'));
  await page.getByLabel(`New owner of ${first.name}`).selectOption(b2.userId);
  await page.getByLabel(`New owner of ${third.name}`).selectOption(d.userId);
  await page.getByRole('switch', { name: /I understand/ }).check();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/(sign-in|welcome)/);

  expect(await roleOf(b2.api, first.id, b2.userId), 'heir owns the first deck').toBe('owner');
  expect(await roleOf(d.api, third.id, d.userId), 'D owns the third deck').toBe('owner');

  const adminApi = await adminApiContext(playwright, ADMIN_EMAIL);
  await adminApi.put('me/analytics-consent', { data: { value: 'declined', source: 'settings' } });
  const context = await browser.newContext({
    baseURL: stack.webUrl,
    storageState: await adminApi.storageState(),
  });
  try {
    const admin: Page = await context.newPage();
    await admin.goto(webUrl('/admin/decks'));
    const row = admin.getByRole('listitem').filter({ hasText: second.name });
    await expect(row).toBeVisible();
    await expect(admin.getByRole('listitem').filter({ hasText: first.name })).toHaveCount(0);
    await row.getByLabel('Member').selectOption(c.userId);
    await row.getByRole('button', { name: `Make owner of ${second.name}` }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'Make owner' }).click();
    await expect(row).toHaveCount(0);
    expect(await roleOf(c.api, second.id, c.userId), 'C owns the second deck').toBe('owner');
  } finally {
    await context.close();
    await adminApi.dispose();
  }
});
