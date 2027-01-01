import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * D590 / FR-014: reader surfaces take their words from `*-copy.ts` modules keyed by language, so an
 * English literal in them fails here. Words a person reads or hears move to copy, never to ALLOWED.
 */
const root = `${import.meta.dirname}/`;
const FOLDERS = [
  'app',
  'ui',
  'lib',
  'api',
  'browse',
  'cards',
  'items',
  'event-cards',
  'reminders',
  'surveys',
  'search',
  'notifications',
  'decks',
  'deck-header',
  'settings',
  'profile',
  'saved',
  'about',
];
// The routes whose id is in the Reader list of contracts/reader-frame.md.
const READER_ROUTES = [
  'index',
  'd.$slug',
  'd.$slug.index',
  'd.$slug.browse',
  'd.$slug.c.$category',
  'd.$slug.favorites',
  'd.$slug.upcoming',
  'd.$slug.to-check',
  'd.$slug.archived',
  'd.$slug.search',
  'i.$itemId',
  'notifications',
  'saved',
  'settings',
  'settings_.profile',
  'settings_.delete',
  'settings_.second-step',
];

/** English that nobody reads on a reader screen, by file and exact string (`{}` = a template hole). */
const ALLOWED: Record<string, Record<string, string>> = {
  'about/about-info.ts': {
    Cloudinary: 'product name',
    Umami: 'product name',
    '© {} The Gobbits': 'copyright holder',
    '© The Gobbits': 'copyright holder',
  },
  'about/AboutSheet.tsx': { 'Mozilla Public License 2.0': 'license name' },
  'api/api-error.ts': {
    'HTTP {}': 'Error.message, screens use the problem copy',
    ApiError: 'error class name',
  },
  'api/create-category.ts': { NFKD: 'Unicode normalisation form' },
  'api/reports.ts': { 'Retry-After': 'HTTP header name' },
  'api/second-step.ts': { 'Retry-After': 'HTTP header name' },
  'browse/BrowseStack.tsx': { end: 'marker in a memo key' },
  'browse/category-cycle.ts': { All: 'test-only default, BrowseScreen passes the copy' },
  'browse/detect/Detected.tsx': { 'Clipboard unavailable': 'thrown and caught, never shown' },
  'cards/media/format.ts': {
    '1 page': 'pageCount, editor only (English)',
    '{} pages': 'pageCount, editor only (English)',
  },
  'cards/media/MediaFacade.tsx': { 'PDF{}': 'format name' },
  'event-cards/add-to-calendar.ts': { 'Not a readable event': 'thrown and caught, never shown' },
  'lib/device-time-zone.ts': { UTC: 'time zone id' },
  'settings/CopyButton.tsx': { 'Clipboard unavailable': 'thrown and caught, never shown' },
};

/** Attributes, component props and object keys whose value is shown or spoken. */
const SPOKEN =
  /^(aria-(label|description|valuetext|roledescription|placeholder)|alt|title|label|placeholder|message|tip|heading|hint|text|description|subject|\w+(Label|Title|Text|Reason|Message|Heading))$/;
/** Attributes and keys that hold spaces or capitals but never words. */
const WORDLESS = /^(className|rel|d|transform|viewBox|points|sizes|accept|rootMargin|data-.*)$/;
/** A `[tag]` log line, a CSS selector, a BEM class list or an arrow key name. */
const NOT_WORDS = /^\[[a-z-]+\] |^\.[a-z]|\[[\w-]+[\]=]|^[a-z_ -]*--|^Arrow(Up|Down|Left|Right)$/;
const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.InKeyword,
]);
const PASS_THROUGH = new Set([
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.PlusToken,
]);

/** The node that decides what a string is for, past conditions, fallbacks and templates. */
function position(node: ts.Node): ts.Node {
  let parent = node.parent;
  while (
    ts.isJsxExpression(parent) ||
    ts.isConditionalExpression(parent) ||
    ts.isParenthesizedExpression(parent) ||
    ts.isTemplateSpan(parent) ||
    ts.isTemplateExpression(parent) ||
    ts.isAsExpression(parent) ||
    (ts.isBinaryExpression(parent) && PASS_THROUGH.has(parent.operatorToken.kind))
  ) {
    parent = parent.parent;
  }
  return parent;
}

function inCode(node: ts.Node): boolean {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isJsxElement(at) && at.openingElement.tagName.getText() === 'code') return true;
  }
  return false;
}

/** Whether a literal reads as words where it stands. */
function isCopy(node: ts.Node, text: string): boolean {
  const words = text.replace(/Gobbit|&#?\w+;|\{\}/g, '');
  if (!/[A-Za-z]{2}/.test(words) || inCode(node)) return false;
  if (ts.isJsxText(node)) return true;
  const at = position(node);
  // JSX shows it: any word counts.
  if (ts.isJsxElement(at) || ts.isJsxFragment(at)) return true;
  if (ts.isJsxAttribute(at) || ts.isPropertyAssignment(at)) {
    if (at.name === node) return false;
    if (SPOKEN.test(at.name.getText())) return true;
    if (WORDLESS.test(at.name.getText())) return false;
  }
  if (ts.isCaseClause(at) || ts.isElementAccessExpression(at)) return false;
  if (ts.isBinaryExpression(at) && COMPARISONS.has(at.operatorToken.kind)) return false;
  if (ts.isCallExpression(at) && /^console\.|matchMedia$/.test(at.expression.getText())) {
    return false;
  }
  if (NOT_WORDS.test(text)) return false;
  // Anywhere else, a lone lower-case word is a key or a value; a capital or a space is a sentence.
  return /^\s*[A-Z]|\s/.test(words);
}

function scan(file: string, text: string): { line: number; text: string }[] {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const found: { line: number; text: string }[] = [];
  const check = (node: ts.Node, value: string) => {
    if (!isCopy(node, value)) return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    found.push({ line: line + 1, text: value.trim() });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isLiteralTypeNode(node)) return;
    if (ts.isJsxText(node) || ts.isStringLiteralLike(node)) check(node, node.text);
    if (ts.isTemplateExpression(node)) {
      const parts = [node.head, ...node.templateSpans.map((span) => span.literal)];
      check(node, parts.map((part) => part.text).join('{}'));
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

// icon-paths.ts is SVG path data, not words.
const isSource = (f: string) => !/(\.test\.tsx?|\.d\.ts|-copy\.ts|icon-paths\.ts)$/.test(f);

const folderFiles = FOLDERS.map((folder) =>
  globSync(`${folder}/**/*.{ts,tsx}`, { cwd: root }).filter(isSource),
);
// The one review control outside the review screens (FR-010): it sits in the bottom bar.
const EXTRA_FILES = ['review/ReviewPill.tsx'];
const routeFiles = globSync('routes/*.{ts,tsx}', { cwd: root }).filter((f) =>
  READER_ROUTES.includes(f.slice('routes/'.length).replace(/\.tsx?$/, '')),
);
const found = [...folderFiles.flat(), ...routeFiles, ...EXTRA_FILES].flatMap((file) =>
  scan(file, readFileSync(root + file, 'utf8')).map((hit) => ({ file, ...hit })),
);

describe('reader copy (D590)', () => {
  it('finds the sources', () => {
    expect(FOLDERS.filter((_, i) => folderFiles[i]!.length === 0)).toEqual([]);
    expect(routeFiles).toHaveLength(READER_ROUTES.length);
  });

  it('reader surfaces hold no English literals', () => {
    const offenders = found
      .filter(({ file, text }) => !ALLOWED[file]?.[text])
      .map(({ file, line, text }) => `${file}:${line} "${text}"`);
    expect(offenders, 'move these to the sibling *-copy.ts, with Hebrew').toEqual([]);
  });

  it('the allow list only holds strings still there', () => {
    const stale = Object.entries(ALLOWED).flatMap(([file, strings]) =>
      Object.keys(strings)
        .filter((text) => !found.some((hit) => hit.file === file && hit.text === text))
        .map((text) => `${file} "${text}"`),
    );
    expect(stale, 'remove these from ALLOWED').toEqual([]);
  });

  it.each([
    ['JSX text', '<p>close</p>'],
    ['a spoken attribute', '<button aria-label="close" />'],
    ['a shown component prop', '<Button label="Close" />'],
    ['a single-word toast in a handler', "<Button onClick={() => toast('Saved')} />"],
    ['a conditional attribute', "<img alt={big ? 'photo' : copy.alt} />"],
    ['a conditional child', "<p>{open ? 'close' : copy.open}</p>"],
    ['a template', 'const x = `${count} left`;'],
    ['a fallback', "const x = name ?? 'Member';"],
    ['an object label', "const x = { label: 'close' };"],
    ['a prop nobody listed', '<Confirm yes="Hand over" />'],
    ['bracketed JSX text', '<p>[beta] close</p>'],
    ['a bracketed label', '<input label="save [draft]" />'],
  ])('flags %s', (_name, code) => {
    expect(scan('x.tsx', code)).toHaveLength(1);
  });

  it.each([
    ['class names and paths', '<a className="card open" href="/d/x" d="M1 2" />'],
    ['a class template', '<div className={`chip chip--${size}`} />'],
    ['keys, types and imports', "import x from 'X'; type T = 'All'; const k = y['All'];"],
    ['comparisons', "if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) go('next');"],
    ['logs', "console.warn('Copy failed'); log('[session] request failed');"],
    ['selectors', "const s = 'a, button, [data-detect]';"],
    ['code and the name', '<p><code>POST</code> Gobbit &nbsp;</p>'],
    ['formats', 'const s = `${url} ${width}w`;'],
  ])('passes %s', (_name, code) => {
    expect(scan('x.tsx', code)).toEqual([]);
  });
});
