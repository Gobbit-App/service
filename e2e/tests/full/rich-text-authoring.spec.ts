import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../fixtures/identity';
import { webUrl } from '../../lib/stack';

/**
 * Every formatting capability, authored the way a person does it (real clicks and key presses),
 * then pinned twice: the exact stored Markdown and what the saved card renders. A failure here
 * means the body format changed, which touches every card already stored.
 */

const bodyOf = (page: Page): Locator => page.getByLabel('Body', { exact: true });
const tool = (page: Page, name: string): Locator =>
  page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name, exact: true });

async function openNewCard(page: Page, slug: string, title: string): Promise<Locator> {
  await page.goto(webUrl(`/d/${slug}/new?type=text`));
  await page.getByLabel('Title', { exact: true }).fill(title);
  const body = bodyOf(page);
  await body.click();
  return body;
}

interface Saved {
  id: string;
  body: string;
}

async function saveCard(page: Page, method: 'POST' | 'PATCH' = 'POST'): Promise<Saved> {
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

/** Type `text` with a toolbar toggle on, then turn it off again. */
async function withTool(page: Page, name: string, text: string): Promise<void> {
  await tool(page, name).click();
  await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.type(text);
  await tool(page, name).click();
}

/** Type `text` with a keyboard shortcut on, then off. */
async function withKeys(page: Page, keys: string, text: string): Promise<void> {
  await page.keyboard.press(keys);
  await page.keyboard.type(text);
  await page.keyboard.press(keys);
}

async function pickColour(page: Page, colour: string): Promise<void> {
  await tool(page, 'Text colour').click();
  await page
    .getByRole('group', { name: 'Text colour' })
    .getByRole('button', { name: colour, exact: true })
    .click();
}

/** The saved card's own page. */
async function openSaved(page: Page, id: string): Promise<Locator> {
  await page.goto(webUrl(`/i/${id}`));
  return page.locator('main .card__body');
}

const INLINE_MARKDOWN =
  '**bold** and *italic* and :u[under] and :small[small] and :large[large] and `code` and end';

const INLINE: [selector: string, text: string][] = [
  ['strong', 'bold'],
  ['em', 'italic'],
  ['u', 'under'],
  ['.rt-small', 'small'],
  ['.rt-large', 'large'],
  ['code', 'code'],
];

async function expectInline(scope: Locator): Promise<void> {
  for (const [selector, text] of INLINE) await expect(scope.locator(selector)).toHaveText(text);
}

test('every inline style from the toolbar is stored and rendered @full', async ({
  page,
  webDeck,
}) => {
  test.setTimeout(30_000);
  const body = await openNewCard(page, webDeck.slug, `Inline ${webDeck.slug}`);
  const styles: [button: string, text: string][] = [
    ['Bold', 'bold'],
    ['Italic', 'italic'],
    ['Underline', 'under'],
    ['Small text', 'small'],
    ['Large text', 'large'],
    ['Inline code', 'code'],
  ];
  for (const [button, text] of styles) {
    await withTool(page, button, text);
    await page.keyboard.type(' and ');
  }
  await page.keyboard.type('end');
  await expectInline(body);

  const saved = await saveCard(page);
  expect(saved.body).toBe(INLINE_MARKDOWN);
  await expectInline(await openSaved(page, saved.id));
});

test('the style shortcuts give the same text as the toolbar @full', async ({ page, webDeck }) => {
  test.setTimeout(30_000);
  await openNewCard(page, webDeck.slug, `Keys ${webDeck.slug}`);
  await withKeys(page, 'ControlOrMeta+B', 'bold');
  await page.keyboard.type(' and ');
  await withKeys(page, 'ControlOrMeta+I', 'italic');
  await page.keyboard.type(' and ');
  await withKeys(page, 'ControlOrMeta+U', 'under');
  await page.keyboard.type(' and ');
  await withKeys(page, 'ControlOrMeta+E', 'code');
  await page.keyboard.type(' end');

  const saved = await saveCard(page);
  expect(saved.body).toBe('**bold** and *italic* and :u[under] and `code` end');
});

test('each palette colour can be picked and Default turns it off @full', async ({
  page,
  webDeck,
}) => {
  test.setTimeout(30_000);
  await openNewCard(page, webDeck.slug, `Colours ${webDeck.slug}`);
  const colours = ['Red', 'Orange', 'Green', 'Blue', 'Purple', 'Grey'];
  for (const colour of colours) {
    await pickColour(page, colour);
    await page.keyboard.type(colour);
    await pickColour(page, 'Default colour');
    await page.keyboard.type(' ');
  }
  await page.keyboard.type('plain');

  const saved = await saveCard(page);
  expect(saved.body).toBe(
    ':color[Red]{.red} :color[Orange]{.orange} :color[Green]{.green} :color[Blue]{.blue} :color[Purple]{.purple} :color[Grey]{.grey} plain',
  );
  const card = await openSaved(page, saved.id);
  for (const colour of colours)
    await expect(card.locator(`.rt-color--${colour.toLowerCase()}`)).toHaveText(colour);
});

async function expectBlocks(scope: Locator): Promise<void> {
  for (const level of [1, 2, 3, 4])
    await expect(scope.locator(`h${level}`)).toHaveText(`Head ${level}`);
  await expect(scope.locator('ul > li')).toHaveText(['apple', 'pear']);
  await expect(scope.locator('ol > li')).toHaveText(['first', 'second']);
  await expect(scope.locator('blockquote')).toHaveText('quoted');
  await expect(scope.locator('pre')).toContainText('const a = 1;');
  await expect(scope.locator('a')).toHaveAttribute('href', 'https://example.com/plan');
}

test('every block style and a link from the toolbar are stored and rendered @full', async ({
  page,
  webDeck,
}) => {
  test.setTimeout(30_000);
  const body = await openNewCard(page, webDeck.slug, `Blocks ${webDeck.slug}`);
  for (const level of [1, 2, 3, 4]) {
    await tool(page, `Heading ${level}`).click();
    await page.keyboard.type(`Head ${level}`);
    await page.keyboard.press('Enter');
  }

  await tool(page, 'Link').click();
  await page.getByLabel('Link address').fill('example.com/plan');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  // Enter twice leaves a list or a quote.
  for (const [button, lines] of [
    ['Bulleted list', ['apple', 'pear']],
    ['Numbered list', ['first', 'second']],
    ['Quote', ['quoted']],
  ] as const) {
    await tool(page, button).click();
    for (const line of lines) {
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Enter');
  }

  await tool(page, 'Code block').click();
  await page.keyboard.type('const a = 1;');
  await expectBlocks(body);

  const saved = await saveCard(page);
  expect(saved.body).toBe(
    [
      '# Head 1',
      '## Head 2',
      '### Head 3',
      '#### Head 4',
      '<https://example.com/plan>',
      '- apple\n- pear',
      '1. first\n2. second',
      '> quoted',
      '```\nconst a = 1;\n```',
    ].join('\n\n'),
  );
  await expectBlocks(await openSaved(page, saved.id));
});

test('Markdown typed by hand turns into the same formatting @full', async ({ page, webDeck }) => {
  test.setTimeout(30_000);
  const body = await openNewCard(page, webDeck.slug, `Typed ${webDeck.slug}`);
  await page.keyboard.type('## Heading');
  await page.keyboard.press('Enter');
  await page.keyboard.type('**bold** *italic* `code` end');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- apple');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1. first');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> quoted');

  await expect(body.locator('h2')).toHaveText('Heading');
  await expect(body.locator('strong')).toHaveText('bold');
  await expect(body.locator('em')).toHaveText('italic');
  await expect(body.locator('code')).toHaveText('code');
  await expect(body.locator('ul li')).toHaveText('apple');
  await expect(body.locator('ol li')).toHaveText('first');
  await expect(body.locator('blockquote')).toHaveText('quoted');
  expect((await saveCard(page)).body).toBe(
    '## Heading\n\n**bold** *italic* `code` end\n\n- apple\n\n1. first\n\n> quoted',
  );
});

/** Save the open card again after reopening it, as a person would. */
async function reopen(page: Page, id: string): Promise<Locator> {
  await page.goto(webUrl(`/i/${id}/edit`));
  const body = bodyOf(page);
  await body.click();
  await page.keyboard.press('ControlOrMeta+A');
  return body;
}

async function applyLink(page: Page, address: string): Promise<void> {
  await tool(page, 'Link').click();
  await page.getByLabel('Link address').fill(address);
  await page.keyboard.press('Enter');
}

test('a link on selected words can be added, changed and removed @full', async ({
  page,
  webDeck,
}) => {
  test.setTimeout(30_000);
  await openNewCard(page, webDeck.slug, `Link ${webDeck.slug}`);
  await page.keyboard.type('the plan');
  await page.keyboard.press('ControlOrMeta+A');
  await applyLink(page, 'example.com/plan');
  const saved = await saveCard(page);
  expect(saved.body).toBe('[the plan](https://example.com/plan)');

  await reopen(page, saved.id);
  await applyLink(page, 'example.com/new');
  expect((await saveCard(page, 'PATCH')).body).toBe('[the plan](https://example.com/new)');

  await reopen(page, saved.id);
  await tool(page, 'Link').click();
  await page.getByRole('button', { name: 'Remove link' }).click();
  expect((await saveCard(page, 'PATCH')).body).toBe('the plan');
});

test('styles stack on selected words and Body text ends a heading @full', async ({
  page,
  webDeck,
}) => {
  test.setTimeout(30_000);
  const body = await openNewCard(page, webDeck.slug, `Stacked ${webDeck.slug}`);
  await tool(page, 'Heading 2').click();
  await page.keyboard.type('all at once');
  await tool(page, 'Body text').click();
  await expect(body.locator('h2')).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+A');
  for (const style of ['Bold', 'Italic', 'Underline', 'Large text'])
    await tool(page, style).click();
  await pickColour(page, 'Red');

  const saved = await saveCard(page);
  expect(saved.body).toBe('***:u[:large[:color[all at once]{.red}]]***');
  const card = await openSaved(page, saved.id);
  for (const selector of ['strong', 'em', 'u', '.rt-large', '.rt-color--red'])
    await expect(card.locator(selector), selector).toHaveText('all at once');
});

/** The stored form of one card using most of the grammar; reopening it must not rewrite it. */
const EXISTING = [
  '## Plan',
  '',
  '**bold** *italic* :u[under] :small[small] :large[large] :color[red]{.red}',
  '',
  '- apple',
  '- pear',
  '',
  '> quoted',
  '',
  'Last line',
].join('\n');

test('a stored body survives being reopened and edited @full', async ({ page, api, webDeck }) => {
  test.setTimeout(30_000);
  const res = await api.post(`decks/${webDeck.slug}/items`, {
    data: { type: 'text', title: `Stored ${webDeck.slug}`, body: EXISTING },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as Saved;

  // Saving another field leaves the body exactly as stored.
  await page.goto(webUrl(`/i/${id}/edit`));
  await expect(bodyOf(page).locator('h2')).toHaveText('Plan');
  await page.getByLabel('Title', { exact: true }).fill(`Renamed ${webDeck.slug}`);
  expect((await saveCard(page, 'PATCH')).body).toBe(EXISTING);

  // Typing at the end adds only what was typed.
  await page.goto(webUrl(`/i/${id}/edit`));
  await bodyOf(page).getByText('Last line').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and more');
  expect((await saveCard(page, 'PATCH')).body).toBe(`${EXISTING} and more`);
});
