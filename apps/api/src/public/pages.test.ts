import { describe, expect, it } from 'vitest';
import type { PublicDeck, PublicItem } from '@gobbit/shared';
import {
  badRequestPage,
  categoryPage,
  deckPage,
  itemPage,
  notFoundPage,
  rateLimitedPage,
  searchPage,
  type PageContext,
} from './pages';

const ORIGIN = 'https://gobbit.example';
const ctx: PageContext = {
  origin: ORIGIN,
  robots: 'index',
  publicViewNote: false,
  imageUrl: (id, t) => `https://res.cloudinary.com/demo/image/upload/${t}/${id}`,
  siteImage: `${ORIGIN}/og/private.png`,
};

const deck: PublicDeck = {
  slug: 'our-street',
  name: 'Our street',
  kind: 'communal',
  categories: [{ slug: 'emergency', name: 'Emergency', itemCount: 2 }],
};

function card(over: Partial<PublicItem> = {}): PublicItem {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'text',
    title: 'Water shut-off',
    body: 'The valve is **behind** the bins.',
    payload: {},
    entities: {},
    sourceUrl: null,
    verifiedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    categories: [{ slug: 'emergency', name: 'Emergency' }],
    ...over,
  } as PublicItem;
}

const meta = (html: string, property: string) =>
  new RegExp(`<meta (?:property|name)="${property}" content="([^"]*)">`).exec(html)?.[1];

const allPages = () => [
  deckPage(ctx, { deck, items: [card()], nextCursor: 'abc' }),
  categoryPage(ctx, { deck, category: deck.categories[0]!, items: [card()], nextCursor: null }),
  itemPage(ctx, { deck, item: card(), ogImage: 'https://res.cloudinary.com/demo/og.jpg' }),
  searchPage(ctx, { deck, q: 'water', items: [card()], semantic: true }),
  notFoundPage(),
  rateLimitedPage(),
  badRequestPage(),
];

describe('public pages (D177)', () => {
  it('no page contains a script while analytics is off', () => {
    for (const page of allPages()) {
      expect(page).not.toMatch(/<script/i);
      expect(page).not.toContain('/stats/'); // D257: the tracker only with ANALYTICS_SITE_ID
      expect(page).not.toContain('data-consent'); // D264: no banner or button either
      expect(page).toMatch(/^<!doctype html>/);
    }
  });

  it('a Hebrew card page is lang="he" dir="rtl" with og:locale he_IL', () => {
    const page = itemPage(ctx, {
      deck,
      item: card({ title: 'סגירת מים', body: 'הברז נמצא מאחורי הפחים' }),
      ogImage: 'https://x/og.jpg',
    });
    expect(page).toContain('<html lang="he" dir="rtl">');
    expect(meta(page, 'og:locale')).toBe('he_IL');
  });

  it('"Older" only when there is a next cursor', () => {
    const [withNext, withoutNext] = [
      deckPage(ctx, { deck, items: [card()], nextCursor: 'a/b' }),
      deckPage(ctx, { deck, items: [card()], nextCursor: null }),
    ];
    expect(withNext).toContain('href="/p/our-street?cursor=a%2Fb" rel="next">Older<');
    expect(withoutNext).not.toContain('Older');
  });

  it('deck page lists categories with counts and links cards', () => {
    const page = deckPage(ctx, { deck, items: [card()], nextCursor: null });
    expect(page).toContain('href="/p/our-street/c/emergency"');
    expect(page).toContain('href="/p/our-street/i/00000000-0000-4000-8000-000000000001"');
    expect(page).toContain('The valve is behind the bins.');
  });

  it('shows the public-view note only when asked', () => {
    expect(itemPage(ctx, { deck, item: card(), ogImage: 'x' })).not.toContain('class="note"');
    expect(
      itemPage({ ...ctx, publicViewNote: true }, { deck, item: card(), ogImage: 'x' }),
    ).toContain('class="note"');
  });

  it('"Open in app" goes through sign-in to the app route', () => {
    const page = itemPage(ctx, { deck, item: card(), ogImage: 'x' });
    expect(page).toContain('href="/sign-in?next=%2Fi%2F00000000-0000-4000-8000-000000000001"');
  });
});

describe('Hebrew deck frame and labels (D494)', () => {
  const he: PageContext = { ...ctx, language: 'he' };
  const HEBREW = /[א-ת]/;
  const hePages = () => [
    deckPage(he, { deck, items: [card()], nextCursor: 'abc' }),
    categoryPage(he, { deck, category: deck.categories[0]!, items: [], nextCursor: null }),
    itemPage(he, { deck, item: card(), ogImage: 'x' }),
    searchPage(he, { deck, q: 'water', items: [], semantic: false }),
  ];

  it('every page of a Hebrew deck is he/rtl/he_IL even with English content', () => {
    for (const page of hePages()) {
      expect(page).toContain('<html lang="he" dir="rtl">');
      expect(meta(page, 'og:locale')).toBe('he_IL');
    }
  });

  it('labels are Hebrew, not the English ones', () => {
    const page = deckPage(he, { deck, items: [], nextCursor: 'abc' });
    for (const english of [
      'Older',
      'No cards yet.',
      'Open in',
      'aria-label="Categories"',
      '>Search<',
    ])
      expect(page).not.toContain(english);
    expect(page.slice(page.lastIndexOf('<footer>'))).toContain('<a href="/privacy">פרטיות</a>');
    expect(page).toMatch(/<button type="submit">[^<]*[א-ת]/);
    const search = searchPage(he, { deck, q: 'zzz', items: [], semantic: false });
    expect(search).not.toContain('Text matches only.');
    expect(search).not.toContain('No public cards match.');
    expect(
      itemPage({ ...he, publicViewNote: true }, { deck, item: card(), ogImage: 'x' }),
    ).not.toContain("You're viewing the public page");
  });

  it('wraps deck and category names in <bdi>', () => {
    const page = deckPage(he, { deck, items: [], nextCursor: null });
    expect(page).toContain('<bdi>Our street</bdi>');
    expect(page).toContain('<bdi>Emergency</bdi>');
  });

  it('the consent dialog is Hebrew', () => {
    const page = deckPage(
      { ...he, analytics: { siteId: 'site-1', host: 'gobbit.example' } },
      { deck, items: [], nextCursor: null },
    );
    expect(page).not.toContain('>Allow</button>');
    expect(page).not.toContain('>No thanks</button>');
  });

  it('an English deck keeps the content-based frame and English labels', () => {
    const en: PageContext = { ...ctx, language: 'en' };
    const plain = deckPage(en, { deck, items: [card()], nextCursor: 'abc' });
    expect(plain).toBe(deckPage(ctx, { deck, items: [card()], nextCursor: 'abc' }));
    expect(plain).toContain('<html lang="en" dir="ltr">');
    expect(plain).not.toContain('<bdi>');
    const hebrewContent = itemPage(en, {
      deck,
      item: card({ title: 'סגירת מים', body: 'הברז נמצא מאחורי הפחים' }),
      ogImage: 'x',
    });
    expect(hebrewContent).toContain('<html lang="he" dir="rtl">');
    expect(hebrewContent).toContain('Open in');
  });

  it('Hebrew not-found and bad-request pages; English by default and for 429', () => {
    for (const page of [notFoundPage('he'), badRequestPage('he')]) {
      expect(page).toContain('<html lang="he" dir="rtl">');
      expect(meta(page, 'og:locale')).toBe('he_IL');
      expect(page).toMatch(HEBREW);
      expect(page).not.toMatch(/<script/i);
    }
    expect(notFoundPage()).toBe(notFoundPage('en'));
    expect(badRequestPage()).toBe(badRequestPage('en'));
    expect(notFoundPage()).toContain('<html lang="en" dir="ltr">');
    expect(rateLimitedPage()).toContain('<html lang="en" dir="ltr">');
  });

  it('a not-found page links to sign-in only when given a path to return to', () => {
    expect(notFoundPage()).not.toContain('/sign-in');
    expect(notFoundPage('en', '/c/tips')).toContain(
      '<a href="/sign-in?next=%2Fc%2Ftips">Open in Gobbit</a>',
    );
    expect(notFoundPage('he', '/c/tips')).toContain(
      '<a href="/sign-in?next=%2Fc%2Ftips">פתיחה ב-<bdi>Gobbit</bdi></a>',
    );
  });
});

describe('head tags (D177, D179)', () => {
  it('card page: article, own image, canonical = og:url, large card', () => {
    const page = itemPage(ctx, {
      deck,
      item: card(),
      ogImage: 'https://res.cloudinary.com/demo/og.jpg',
    });
    const canonical = `${ORIGIN}/p/our-street/i/00000000-0000-4000-8000-000000000001`;
    expect(page).toContain(`<link rel="canonical" href="${canonical}">`);
    expect(meta(page, 'og:url')).toBe(canonical);
    expect(meta(page, 'og:type')).toBe('article');
    expect(meta(page, 'og:title')).toBe('Water shut-off');
    expect(meta(page, 'og:description')).toBe('The valve is behind the bins.');
    expect(meta(page, 'og:image')).toBe('https://res.cloudinary.com/demo/og.jpg');
    expect(meta(page, 'twitter:card')).toBe('summary_large_image');
    expect(page).not.toContain('name="robots"');
  });

  it('deck and category pages: website with the site image', () => {
    const page = deckPage(ctx, { deck, items: [], nextCursor: null });
    expect(meta(page, 'og:type')).toBe('website');
    expect(meta(page, 'og:image')).toBe(ctx.siteImage);
    expect(meta(page, 'og:url')).toBe(`${ORIGIN}/p/our-street`);
  });

  it('description is at most 160 characters', () => {
    const page = itemPage(ctx, { deck, item: card({ body: 'word '.repeat(100) }), ogImage: 'x' });
    expect([...meta(page, 'description')!].length).toBeLessThanOrEqual(160);
  });

  it('a title with markup is escaped in the head', () => {
    const page = itemPage(ctx, {
      deck,
      item: card({ title: '"><script>x</script>' }),
      ogImage: 'x',
    });
    expect(page).not.toContain('<script>');
    expect(meta(page, 'og:title')).toBe('&quot;&gt;&lt;script&gt;x&lt;/script&gt;');
  });

  it('shared decks and error pages are noindex', () => {
    expect(
      deckPage({ ...ctx, robots: 'noindex' }, { deck, items: [], nextCursor: null }),
    ).toContain('<meta name="robots" content="noindex">');
    expect(notFoundPage()).toContain('<meta name="robots" content="noindex">');
  });
});

describe('search (D182)', () => {
  it('deck and category pages carry a GET search form for the deck', () => {
    const pages = [
      deckPage(ctx, { deck, items: [], nextCursor: null }),
      categoryPage(ctx, { deck, category: deck.categories[0]!, items: [], nextCursor: null }),
    ];
    for (const page of pages) {
      expect(page).toContain('<form class="search" method="get" action="/p/our-street/search"');
      expect(page).toContain('name="q"');
    }
  });

  it('escapes the query, lists results and is always noindex', () => {
    const page = searchPage(ctx, {
      deck,
      q: '"><script>x</script>',
      items: [card()],
      semantic: true,
    });
    expect(page).not.toMatch(/<script/i);
    expect(page).toContain('value="&quot;&gt;&lt;script&gt;x&lt;/script&gt;"');
    expect(page).toContain(`href="/p/our-street/i/${card().id}"`);
    expect(meta(page, 'robots')).toBe('noindex');
    expect(page).not.toContain('Text matches only.');
  });

  it('notes text-only results and says when nothing matches', () => {
    const page = searchPage(ctx, { deck, q: 'zzz', items: [], semantic: false });
    expect(page).toContain('Text matches only.');
    expect(page).toContain('No public cards match.');
  });

  it('an empty query shows only the form', () => {
    const page = searchPage(ctx, { deck, q: '', items: [], semantic: true });
    expect(page).toContain('role="search"');
    expect(page).not.toContain('No public cards match.');
  });
});

describe('analytics (D257, D264)', () => {
  const on: PageContext = { ...ctx, analytics: { siteId: 'site-1', host: 'gobbit.example' } };
  const scripts = (html: string) => html.match(/<script[^>]*>/g) ?? [];

  it('each public page names its own pattern and screen, never the slug or title', () => {
    const pages: [string, string, string][] = [
      [deckPage(on, { deck, items: [card()], nextCursor: null }), '/p/:deck', 'Public deck'],
      [
        categoryPage(on, { deck, category: deck.categories[0]!, items: [], nextCursor: null }),
        '/p/:deck/c/:category',
        'Public category',
      ],
      [itemPage(on, { deck, item: card(), ogImage: 'x' }), '/p/:deck/i/:item', 'Public card'],
      [
        searchPage(on, { deck, q: 'water', items: [], semantic: true }),
        '/p/:deck/search',
        'Public search',
      ],
    ];
    for (const [html, pattern, name] of pages) {
      const tags = scripts(html).join('\n');
      expect(scripts(html)).toEqual([
        `<script defer src="/analytics/page.js" data-website-id="site-1" data-domains="gobbit.example" data-pattern="${pattern}" data-screen="${name}">`,
      ]);
      expect(tags).not.toMatch(/our-street|Water|Emergency/);
    }
  });

  it('renders the closed consent dialog after the header and the Analytics button in the footer (D264)', () => {
    const html = deckPage(on, { deck, items: [card()], nextCursor: null });
    const header = html.indexOf('</header>');
    const banner = html.indexOf('<dialog class="consent" data-consent-banner');
    expect(banner).toBeGreaterThan(header);
    expect(banner).toBeLessThan(html.indexOf('<h1>'));
    expect(html).toContain('data-consent-choice="allowed">Allow</button>');
    expect(html).toContain('data-consent-choice="declined">No thanks</button>');
    const footer = html.slice(html.lastIndexOf('<footer>'));
    expect(footer).toContain('data-consent-open hidden>Analytics</button>');
  });

  it('error pages never carry the tracker or the banner', () => {
    for (const page of [notFoundPage(), rateLimitedPage(), badRequestPage()]) {
      expect(page).not.toMatch(/<script/i);
      expect(page).not.toContain('data-consent');
    }
  });
});
