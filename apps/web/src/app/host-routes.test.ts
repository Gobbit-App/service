import { describe, expect, it, afterEach } from 'vitest';
import { hostHref, setDeckHost } from './host';

// Pages that belong to the account: a deck host sends people to the main site for them.
const MAIN_SITE = ['/account', '/admin', '/set-password', '/settings'];

const topLevel = [
  ...new Set(
    Object.keys(import.meta.glob('../routes/*.tsx'))
      .map((file) => file.slice('../routes/'.length))
      // `d.*` is the deck itself, `-*` are tests, `__root` and `index` are not addresses of their own.
      .filter((file) => !/^(d\.|-|__root|index\.)/.test(file))
      .map((file) => `/${file.split('.')[0]!.replace(/_$/, '')}`),
  ),
];

describe('every top-level page has a home on a deck host', () => {
  afterEach(() => setDeckHost(null));

  it.each(topLevel)('%s stays on the host unless it is a main-site page', (path) => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://main.example',
    });
    expect(hostHref(path).document).toBe(MAIN_SITE.includes(path));
  });
});
