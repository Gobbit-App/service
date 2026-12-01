// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync('apps/web/public/analytics/page.js', 'utf8');
const KEY = 'gobbit.analytics.consent';
const AT = '2026-11-01T10:00:00.000Z';

/** Runs page.js with its own `<script data-…>` as `currentScript`, then opens the "current choice" line. */
function currentLine(dataset: Record<string, string>): string {
  localStorage.setItem(KEY, JSON.stringify({ value: 'allowed', at: AT }));
  document.body.innerHTML = `
<dialog data-consent-banner>
<p data-consent-current data-allowed="Allowed {date}." data-declined="No {date}." hidden></p>
</dialog>
<button type="button" data-consent-open hidden>Analytics</button>`;
  const script = document.createElement('script');
  Object.assign(script.dataset, dataset);
  vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
  new Function(source)();
  document.querySelector<HTMLButtonElement>('[data-consent-open]')!.click();
  return document.querySelector('[data-consent-current]')!.textContent!;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('page.js consent date language (D500)', () => {
  it('formats the date with data-lang when the page sets it', () => {
    const date = new Date(AT).toLocaleDateString('he');
    expect(date).not.toBe(new Date(AT).toLocaleDateString('en-US'));
    expect(currentLine({ lang: 'he' })).toBe(`Allowed ${date}.`);
  });

  it('formats exactly as today without data-lang', () => {
    expect(currentLine({})).toBe(`Allowed ${new Date(AT).toLocaleDateString()}.`);
  });
});
