import { expect, SMOKE_CATEGORY, test } from '../../fixtures/identity';
import { EMAIL_DOMAIN } from '../../lib/stack-config';

/** A fresh address per test: the stack is shared by parallel tests. */
const inviteeEmail = () => `invitee-${Math.random().toString(36).slice(2, 10)}@${EMAIL_DOMAIN}`;

/**
 * D184/D185 deck settings (019, `@full`). The owner sets a category to Everyone, makes the deck
 * public through the confirm step and invites a co-owner, all from the UI. A second admin cannot
 * sign in from e2e (the invite needs the emailed magic link), so role changes of accepted
 * members and the role gates are covered by the integration and component suites.
 */
test('the owner makes the deck public and invites a co-owner from Settings @full', async ({
  page,
  api,
  webDeck,
}) => {
  const invitee = inviteeEmail();
  await page.goto(`/d/${webDeck.slug}`);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Deck settings' }).click();
  await expect(page).toHaveURL(new RegExp(`/d/${webDeck.slug}/settings$`));
  // D717: deck settings holds nothing about the person or the app.
  await expect(page.getByRole('heading', { name: 'Deck settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your tokens' })).toHaveCount(0);

  const visibility = page.getByLabel(`Who sees ${SMOKE_CATEGORY.name}`);
  const categoryPatch = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && /\/categories\//.test(res.url()),
  );
  await visibility.selectOption('public');
  expect((await categoryPatch).status(), 'category PATCH').toBe(200);

  await page.getByRole('switch', { name: 'Public' }).click();
  const dialog = page.getByRole('dialog', { name: 'Make this deck public?' });
  await expect(dialog).toContainText(SMOKE_CATEGORY.name);
  await dialog.getByRole('button', { name: 'Make public' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('switch', { name: 'Public' })).toBeChecked();
  await expect(page.getByText(`/p/${webDeck.slug}`)).toBeVisible();

  const deck = await api.get(`decks/${webDeck.id}`);
  expect(((await deck.json()) as { isPublic: boolean }).isPublic, 'deck is public').toBe(true);

  const invite = page.getByRole('form', { name: 'Invite someone' });
  await invite.getByLabel('Email').fill(invitee);
  await invite.getByLabel('Role').selectOption('owner');
  await invite.getByRole('button', { name: 'Send invite' }).click();
  await expect(invite.getByRole('status')).toContainText(`Invite sent to ${invitee}`);
  const row = page.getByRole('listitem').filter({ hasText: invitee });
  await expect(row).toContainText('Invited · Co-owner');
  await expect(row.getByRole('button', { name: /^Cancel invite/ })).toBeVisible();
});

/**
 * D192 (022, `@full`): the owner turns on "Publish shares from publishers directly" and it is
 * still on after a reload. The maintainer's disabled switch is covered by `DeckSection.test.tsx`
 * (a second admin cannot sign in from e2e, see above).
 */
test('the owner turns on publishing shares directly and it persists @full', async ({
  page,
  api,
  webDeck,
}) => {
  await page.goto(`/d/${webDeck.slug}/settings`);
  const toggle = page.getByRole('switch', { name: 'Publish shares from publishers directly' });
  await expect(toggle).not.toBeChecked();

  const deckPatch = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/decks/${webDeck.id}`),
  );
  await toggle.click();
  expect((await deckPatch).status(), 'deck PATCH').toBe(200);

  await page.reload();
  await expect(toggle).toBeChecked();
  const deck = await api.get(`decks/${webDeck.id}`);
  expect(
    ((await deck.json()) as { autoPublishShares: boolean }).autoPublishShares,
    'deck auto-publishes shares',
  ).toBe(true);
});
