import { readFile } from 'node:fs/promises';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/** 060 "Your data" (@full): the downloaded file holds the person's cards and no secret; offline the button is disabled. */

test.describe('export @full', () => {
  test('Download my data saves a file with personal and shared cards, no tokens @full', async ({
    page,
    api,
    smokeDeck,
  }) => {
    const personal = `Personal ${smokeDeck.slug}`;
    const shared = `Shared ${smokeDeck.slug}`;
    for (const [deck, title] of [
      ['me', personal],
      [smokeDeck.slug, shared],
    ] as const) {
      const res = await api.post(`decks/${deck}/items`, {
        data: { type: 'text', title, body: 'x' },
      });
      expect(res.status(), `create ${title}`).toBe(201);
    }
    // A share token is a secret the file must list by label only.
    const created = await api.post('me/ingest-tokens', { data: { label: 'export-e2e' } });
    expect(created.status(), 'create ingest token').toBe(201);
    const { token } = (await created.json()) as { token: string };

    await page.goto(webUrl('/settings/profile'));
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download my data' }).click();
    const file = await (await download).path();
    const text = await readFile(file, 'utf8');
    const doc = JSON.parse(text) as {
      format: string;
      version: number;
      decks: { cards: { title: string }[] }[];
    };

    expect(doc.format).toBe('gobbit-account-export');
    expect(doc.version).toBe(1);
    const titles = doc.decks.flatMap((d) => d.cards.map((c) => c.title));
    expect(titles).toContain(personal);
    expect(titles).toContain(shared);
    expect(text).not.toMatch(/ing_[A-Za-z0-9]{10,}/);
    expect(text).not.toContain(token);
  });

  test('offline, the button is disabled @full', async ({ page, context }) => {
    await page.goto(webUrl('/settings/profile'));
    const button = page.getByRole('button', { name: 'Download my data' });
    await expect(button).toBeVisible();
    await expect(button).not.toHaveAttribute('aria-disabled', 'true');
    await context.setOffline(true);
    try {
      await expect(button).toHaveAttribute('aria-disabled', 'true');
    } finally {
      await context.setOffline(false);
    }
  });
});
