import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * D416 (docs/design/ui-system.md): ratchets on the UI system. jsdom renders no CSS, so these read
 * the sources. Lower a baseline when you remove offenders; never raise it.
 */
// Vitest stubs CSS imports, so the stylesheets are read from disk.
const root = `${import.meta.dirname}/`;
const css = Object.fromEntries(
  globSync('**/*.css', { cwd: root }).map((file) => [file, readFileSync(root + file, 'utf8')]),
);
const tsx = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Class names in use today with no CSS rule (test hooks, legacy). New ones need a rule. */
const UNSTYLED_BASELINE = new Set<string>([
  'about',
  'bottom-bar__menu',
  'browse-button',
  'browse-page--state',
  'calc-card__label',
  'composer-dock__save',
  'empty-state__title',
  'entity-chips__chip',
  'event-card',
  'event-fields__link',
  'event-log__scope',
  'event-row__line',
  'event-row__title',
  'file-fields',
  'gallery-card',
  'gallery-fields',
  'image-fields',
  'item-list',
  'media-player--audio',
  'media-player--video',
  'media-unavailable',
  'new-category__add',
  'new-category__cancel',
  'new-deck',
  'reminder-fields',
  'review-diff__row',
  'review-edit',
  'review-pill',
  'rich-editor__root',
  'share-button',
  'share-form',
  'shares',
  'toast__message',
  'token-form',
]);
/**
 * What may flow onto a second line: text, facts, chips that are content, thumbnails, and a field
 * beside its own button. Never a group of controls (ui-system.md §2).
 */
const MAY_WRAP = new Set<string>([
  '.about__update',
  '.admin-form__row',
  '.admin-member',
  '.admin-public__url',
  '.browse-section__categories',
  '.card-editor fieldset',
  '.card__chips',
  '.card__meta',
  '.category-chips__list',
  '.editor__banner',
  '.entity-chips',
  '.event-fields__times',
  '.event-notify__row',
  '.event-notify__summary',
  '.image-fields__failed',
  '.image-fields__progress',
  '.import-row__category',
  '.recent-searches ul',
  '.review-source',
  '.rich-editor__fallback',
  '.rich-editor__panel',
  '.saved-entry__labels',
  '.saved-error',
  '.share-thumbs',
  '.survey-notice--blocked',
  '.token-list__item',
  '.waitlist-row',
]);
const RAW_SPACING_BASELINE = 175;
const RAW_FONT_SIZE_BASELINE = 68;
const BREAKPOINTS = new Set(['479.98px', '480px', '600px', '767.98px', '768px']);
/** Legacy breakpoints (ui-system.md §3); remove as they go, never add. */
const LEGACY_BREAKPOINTS = new Set(['400px', '760px', '767px']);

const allCss = Object.values(css).join('\n');
const wrapping = [
  ...allCss
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{};]+)\{[^{}]*flex-(?:wrap|flow):[^;}]*\bwrap\b/g),
].flatMap((m) => m[1]!.split(',').map((selector) => selector.trim().replace(/\s+/g, ' ')));
const declarations = (pattern: RegExp) =>
  Object.entries(css).flatMap(([file, text]) =>
    text
      .split('\n')
      .map((line, i) => ({ line: line.trim(), at: `${file}:${i + 1}` }))
      .filter(({ line }) => pattern.test(line)),
  );

function classesInUse(): Map<string, string> {
  const found = new Map<string, string>();
  for (const [file, text] of Object.entries(tsx)) {
    for (const m of text.matchAll(
      /className=(?:"([^"]*)"|\{\s*(?:`([^`]*)`|'([^']*)'|"([^"]*)"))/g,
    )) {
      const value = m.slice(1).find((g) => g !== undefined) ?? '';
      // A name glued to `${…}` is a modifier prefix (`share-row--${state}`), not a class.
      const literal = value.replace(/[\w-]*\$\{[^}]*\}[\w-]*/g, ' ');
      for (const name of literal.split(/\s+/).filter((c) => /^[a-z][\w-]*$/i.test(c))) {
        if (!found.has(name)) found.set(name, file);
      }
    }
  }
  return found;
}

/** Any `…Button` counts, so a wrapper component can't hide one; icon buttons are the exception. */
const isRowButton = (tag: string) => /(Button|ButtonLink)$/.test(tag) && tag !== 'IconButton';
type JsxNode = ts.JsxElement | ts.JsxSelfClosingElement;
const isElement = (node: ts.Node): node is JsxNode =>
  ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
const tagOf = (node: JsxNode) =>
  (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText();

/** The most buttons a node can put side by side: sees through fragments, conditions and `.map`. */
function sideBySide(node: ts.Node): number {
  if (isElement(node)) return isRowButton(tagOf(node)) ? 1 : 0;
  if (ts.isConditionalExpression(node)) {
    return Math.max(sideBySide(node.whenTrue), sideBySide(node.whenFalse));
  }
  let sum = 0;
  node.forEachChild((child) => void (sum += sideBySide(child)));
  const isMap =
    ts.isCallExpression(node) && /\.(map|flatMap)$/.test(node.expression.getText().trim());
  return isMap && sum > 0 ? 2 : sum;
}

function buttonRowProblems(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const problems: string[] = [];
  const visit = (node: ts.Node, insideJsx: boolean) => {
    const at = () => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    if (ts.isJsxElement(node) || (ts.isJsxFragment(node) && !insideJsx)) {
      const inRow = ts.isJsxElement(node) && tagOf(node) === 'ButtonRow';
      const buttons = node.children.reduce((sum, child) => sum + sideBySide(child), 0);
      if (!inRow && buttons > 1) problems.push(`${at()}: ${buttons} buttons outside <ButtonRow>`);
    }
    if (isElement(node) && /^[a-z]/.test(tagOf(node))) {
      let parent = node.parent;
      while (parent && !ts.isJsxElement(parent)) parent = parent.parent;
      if (parent && tagOf(parent) === 'ButtonRow') {
        problems.push(`${at()}: <${tagOf(node)}> inside <ButtonRow>, which holds buttons only`);
      }
    }
    const inside = insideJsx || isElement(node) || ts.isJsxFragment(node);
    node.forEachChild((child) => visit(child, inside));
  };
  visit(source, false);
  return problems;
}

describe('UI system (D416)', () => {
  it('finds the sources', () => {
    expect(Object.keys(css).length).toBeGreaterThan(10);
    expect(Object.keys(tsx).length).toBeGreaterThan(50);
  });

  it('every class a component uses has a CSS rule', () => {
    const styled = new Set([...allCss.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]));
    const unstyled = [...classesInUse()]
      .filter(([name]) => !styled.has(name) && !UNSTYLED_BASELINE.has(name))
      .map(
        ([name, file]) =>
          `.${name} (${file}): give it a rule or use a layout class (ui-system.md §2)`,
      );
    expect(unstyled).toEqual([]);
  });

  it('the unstyled baseline only lists classes still used without a rule', () => {
    const styled = new Set([...allCss.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]));
    const used = classesInUse();
    const stale = [...UNSTYLED_BASELINE].filter((name) => styled.has(name) || !used.has(name));
    expect(stale, 'remove these from UNSTYLED_BASELINE').toEqual([]);
  });

  it('spacing uses tokens, not raw px', () => {
    const raw = declarations(
      /^(gap|row-gap|column-gap|margin[\w-]*|padding[\w-]*):[^;]*\b[1-9]\d*px/,
    );
    expect(raw.length, raw.map((r) => r.at).join('\n')).toBeLessThanOrEqual(RAW_SPACING_BASELINE);
  });

  it('font sizes use tokens', () => {
    const raw = declarations(/^font-size:\s*[\d.]+(rem|px|em)\b/);
    expect(raw.length, raw.map((r) => r.at).join('\n')).toBeLessThanOrEqual(RAW_FONT_SIZE_BASELINE);
  });

  it('media queries use the listed breakpoints', () => {
    const off = [...allCss.matchAll(/\((?:min|max)-width:\s*([\d.]+px)\)/g)]
      .map((m) => m[1])
      .filter((bp) => !BREAKPOINTS.has(bp) && !LEGACY_BREAKPOINTS.has(bp));
    expect(off).toEqual([]);
  });

  it('only listed content wraps; controls never do', () => {
    expect(wrapping.filter((selector) => !MAY_WRAP.has(selector))).toEqual([]);
    expect(
      [...MAY_WRAP].filter((selector) => !wrapping.includes(selector)),
      'remove these from MAY_WRAP',
    ).toEqual([]);
  });

  it('two or more text buttons sit in a ButtonRow, so they never wrap or differ in width', () => {
    const problems = Object.entries(tsx).flatMap(([file, text]) => buttonRowProblems(file, text));
    expect(problems, 'use ui/buttons/ButtonRow (ui-system.md §2)').toEqual([]);
  });

  it.each([
    ['a plain div', '<div><Button /><Button /></div>', 1],
    ['a component parent', '<Section><ButtonLink /><PickButton /></Section>', 1],
    ['conditions and fragments', '<div><Button />{a && <><Button /></>}</div>', 1],
    ['wrapped buttons', '<div><LikeButton /><UsefulButton /></div>', 1],
    ['a mapped button', '<div>{list.map((x) => <Button key={x} />)}</div>', 1],
    ['a bare fragment', '<><Button /><Button /></>', 1],
    ['text inside a row', '<ButtonRow><Button /><p /></ButtonRow>', 1],
    ['a ButtonRow', '<ButtonRow><Button />{a && <><Button /></>}</ButtonRow>', 0],
    ['either of two buttons', '<div>{a ? <Button /> : <Button />}</div>', 0],
    ['one button beside icons', '<div><Button /><IconButton /><p /></div>', 0],
  ])('the button row check reads %s', (_name, jsx, count) => {
    expect(buttonRowProblems('x.tsx', `const x = ${jsx};`)).toHaveLength(count);
  });
});
