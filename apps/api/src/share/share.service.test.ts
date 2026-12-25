import { describe, expect, it, vi } from 'vitest';
import type { OgImageRecord, ShareRecord, ShareRepo } from '../repositories/share.repo';
import { MemoryOgStore } from './og-store';
import type { OgRenderer } from './render';
import { createShareService, type ShareServiceDeps } from './share.service';

const ITEM_ID = '0b9a3c1e-4f2d-4c6b-9a8e-1d2c3b4a5f60';
const ORIGIN = 'https://gobbit.example';
const PNG = new Uint8Array([137, 80, 78, 71]);

function makeRecord(
  overrides: Partial<ShareRecord['item']> & { cover?: { publicId: string } | null } = {},
): ShareRecord {
  return {
    item: {
      id: ITEM_ID,
      type: 'text',
      status: 'published',
      title: 'Grandma soup',
      body: 'Boil **water** with salt.',
      payload: {},
      deletedAt: null,
      cover: null,
      ...overrides,
    } as ShareRecord['item'],
    deck: {
      id: 'deck-1',
      slug: 'family',
      name: 'Family',
      kind: 'shared',
      isPublic: true,
      surveysPublic: false,
      isDefault: false,
    },
    categories: [
      { name: 'General', visibility: 'shared' },
      { name: 'Recipes', visibility: 'public' },
    ],
  };
}

function fakeRepo(record: ShareRecord | null, existing: OgImageRecord | null = null) {
  const saved: OgImageRecord[] = [];
  const repo = {
    findRecord: vi.fn(async () => record),
    findOgImage: vi.fn(async () => existing),
    saveOgImage: vi.fn(async (row: OgImageRecord) => {
      saved.push(row);
    }),
  } as unknown as ShareRepo;
  return { repo, saved };
}

function setup(record: ShareRecord | null, overrides: Partial<ShareServiceDeps> = {}) {
  const { repo, saved } = fakeRepo(record);
  const store = new MemoryOgStore('demo');
  const render: OgRenderer = vi.fn(async () => PNG);
  const log = vi.fn();
  const service = createShareService({
    repo,
    origin: ORIGIN,
    store,
    renderer: async () => render,
    log,
    ...overrides,
  });
  return { service, repo, saved, store, render, log };
}

const ogImage = (html: string) => /property="og:image" content="([^"]+)"/.exec(html)?.[1];

describe('share service — private mode (D58/D59)', () => {
  it('serves identical bodies for a missing item and a private one', async () => {
    const missing = await setup(null).service.sharePage(ITEM_ID);
    const privateDeck = makeRecord();
    privateDeck.deck.isPublic = false;
    const hidden = await setup(privateDeck).service.sharePage(ITEM_ID);

    expect(hidden).toBe(missing);
    expect(missing).toContain('A card was shared with you');
    expect(missing).not.toContain('Grandma');
    expect(ogImage(missing)).toBe(`${ORIGIN}/og/private.png`);
  });

  it('does not query the database for a non-uuid id', async () => {
    const { service, repo } = setup(makeRecord());
    const html = await service.sharePage('not-a-uuid');

    expect(repo.findRecord).not.toHaveBeenCalled();
    expect(html).toContain('A card was shared with you');
  });

  it('treats proposed, archived and deleted items as private', async () => {
    for (const item of [
      { status: 'proposed' as const },
      { status: 'archived' as const },
      { deletedAt: new Date() },
    ]) {
      const html = await setup(makeRecord(item)).service.sharePage(ITEM_ID);
      expect(html).not.toContain('Grandma');
    }
  });
});

describe('share service — public mode (D59–D61)', () => {
  it('renders, uploads and records a new image, then reuses it', async () => {
    const { service, store, saved, render } = setup(makeRecord());
    const html = await service.sharePage(ITEM_ID);

    expect(html).toContain('Grandma soup');
    expect(html).toContain('Boil water with salt.');
    expect(render).toHaveBeenCalledOnce();
    expect(saved).toHaveLength(1);
    expect(store.uploads.get(saved[0]!.publicId)).toBe(PNG);
    expect(ogImage(html)).toBe(store.deliveryUrl(saved[0]!.publicId));

    const { repo: cachedRepo } = fakeRepo(makeRecord(), saved[0]!);
    const cachedRender = vi.fn(async () => PNG);
    const cached = createShareService({
      repo: cachedRepo,
      origin: ORIGIN,
      store,
      renderer: async () => cachedRender,
    });
    expect(ogImage(await cached.sharePage(ITEM_ID))).toBe(ogImage(html));
    expect(cachedRender).not.toHaveBeenCalled();
  });

  it('uses the card picture for image items without rendering', async () => {
    const record = makeRecord({ type: 'media', payload: { publicId: 'family/soup', alt: 'Soup' } });
    const { service, render } = setup(record);
    const html = await service.sharePage(ITEM_ID);

    expect(render).not.toHaveBeenCalled();
    expect(ogImage(html)).toContain('c_fill,w_1200,h_630,f_jpg/family/soup');
  });

  it("uses a gallery's cover, a video's still and a PDF's first page (D397)", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        { kind: 'image', images: [{ publicId: 'f/cover' }, { publicId: 'f/two' }] },
        'image/upload/c_fill,w_1200,h_630,f_jpg/f/cover',
      ],
      [
        { kind: 'video', publicId: 'f/clip' },
        'video/upload/so_auto,c_fill,w_1200,h_630/f/clip.jpg',
      ],
      [
        { kind: 'pdf', publicId: 'f/doc', pages: 2 },
        'image/upload/pg_1,c_fill,g_north,w_1200,h_630,f_jpg/f/doc',
      ],
    ];
    for (const [payload, expected] of cases) {
      const { service, render } = setup(makeRecord({ type: 'media', payload }));
      expect(ogImage(await service.sharePage(ITEM_ID))).toContain(expected);
      expect(render).not.toHaveBeenCalled();
    }
  });

  it('renders the generated card picture for an audio card', async () => {
    const { service, render } = setup(
      makeRecord({
        type: 'media',
        payload: { kind: 'audio', publicId: 'f/memo', durationMs: 4100 },
      }),
    );
    await service.sharePage(ITEM_ID);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('falls back to the private image and logs when rendering fails', async () => {
    const { service, saved, log } = setup(makeRecord(), {
      renderer: async () => async () => {
        throw new Error('boom');
      },
    });
    const html = await service.sharePage(ITEM_ID);

    expect(html).toContain('Grandma soup');
    expect(ogImage(html)).toBe(`${ORIGIN}/og/private.png`);
    expect(saved).toHaveLength(0);
    expect(log).toHaveBeenCalledOnce();
  });

  it('falls back when rendering exceeds the budget', async () => {
    const { service, log } = setup(makeRecord(), {
      renderBudgetMs: 5,
      renderer: async () => () => new Promise<Uint8Array>((r) => setTimeout(() => r(PNG), 50)),
    });

    expect(ogImage(await service.sharePage(ITEM_ID))).toBe(`${ORIGIN}/og/private.png`);
    expect(log).toHaveBeenCalledOnce();
  });

  it('uses the private image when no store is configured', async () => {
    const { service, render } = setup(makeRecord(), { store: null });

    expect(ogImage(await service.sharePage(ITEM_ID))).toBe(`${ORIGIN}/og/private.png`);
    expect(render).not.toHaveBeenCalled();
  });

  it('derives lang and locale from the card text', async () => {
    const { service } = setup(makeRecord({ title: 'מרק של סבתא', body: 'מים ומלח' }));
    const html = await service.sharePage(ITEM_ID);

    expect(html).toContain('<html lang="he">');
    expect(html).toContain('he_IL');
  });
});

describe('share service — card cover and snapshot (044 FR-010, D413)', () => {
  const COVER = 'gobbit/items/d1/cover';
  const SNAP = 'gobbit/items/d1/snap';
  const layer = (id: string) => id.replaceAll('/', ':');
  const link = (extra = {}) =>
    makeRecord({
      type: 'link',
      payload: { url: 'https://a.example', preview: { publicId: SNAP } },
      ...extra,
    });
  const failing = { renderer: async () => async () => Promise.reject(new Error('boom')) };

  it('overlays the cover on the generated card', async () => {
    const { service, saved } = setup(makeRecord({ cover: { publicId: COVER } }));
    const url = ogImage(await service.sharePage(ITEM_ID))!;
    expect(url).toContain('l_');
    expect(url).toContain(layer(COVER));
    expect(url).toContain(saved[0]!.publicId);
  });

  it('a cover beats the link snapshot; the snapshot is used without one', async () => {
    const both = ogImage(
      await setup(link({ cover: { publicId: COVER } })).service.sharePage(ITEM_ID),
    )!;
    expect(both).toContain(layer(COVER));
    expect(both).not.toContain(layer(SNAP));
    const snap = ogImage(await setup(link()).service.sharePage(ITEM_ID))!;
    expect(snap).toContain(layer(SNAP));
  });

  it('uses an event snapshot', async () => {
    const record = makeRecord({
      type: 'event',
      payload: { startsAt: '2030-01-01T10:00:00Z', preview: { publicId: SNAP } },
    });
    expect(ogImage(await setup(record).service.sharePage(ITEM_ID))).toContain(layer(SNAP));
  });

  it('a media photo still wins over a cover', async () => {
    const record = makeRecord({
      type: 'media',
      payload: { publicId: 'family/soup', alt: 'Soup' },
      cover: { publicId: COVER },
    });
    const { service, render } = setup(record);
    const url = ogImage(await service.sharePage(ITEM_ID))!;
    expect(url).toContain('c_fill,w_1200,h_630,f_jpg/family/soup');
    expect(url).not.toContain(layer(COVER));
    expect(render).not.toHaveBeenCalled();
  });

  it('serves the visual alone when rendering fails', async () => {
    const { service } = setup(makeRecord({ cover: { publicId: COVER } }), failing);
    expect(ogImage(await service.sharePage(ITEM_ID))).toContain(
      `c_fill,g_auto,w_1200,h_630,f_jpg/${COVER}`,
    );
  });

  it('serves the visual alone when rendering exceeds the budget', async () => {
    const { service } = setup(makeRecord({ cover: { publicId: COVER } }), {
      renderBudgetMs: 5,
      renderer: async () => () => new Promise<Uint8Array>((r) => setTimeout(() => r(PNG), 50)),
    });
    expect(ogImage(await service.sharePage(ITEM_ID))).toContain(
      `c_fill,g_auto,w_1200,h_630,f_jpg/${COVER}`,
    );
  });

  it('falls back to the private image when rendering fails and there is no visual', async () => {
    const { service } = setup(makeRecord(), failing);
    expect(ogImage(await service.sharePage(ITEM_ID))).toBe(`${ORIGIN}/og/private.png`);
  });

  it('private mode has nothing from the card', async () => {
    const record = makeRecord({ cover: { publicId: COVER } });
    record.deck.isPublic = false;
    const html = await setup(record).service.sharePage(ITEM_ID);
    expect(html).not.toContain(COVER);
    expect(html).not.toContain(layer(COVER));
    expect(ogImage(html)).toBe(`${ORIGIN}/og/private.png`);
  });
});

describe('share service — public pages (D177, D181)', () => {
  it('publicTarget points a public card at its public page', async () => {
    const { service } = setup(makeRecord());
    expect(await service.publicTarget(ITEM_ID)).toBe(`${ORIGIN}/p/family/i/${ITEM_ID}`);
  });

  it('publicTarget is null for private cards, personal and default decks', async () => {
    const privateCard = makeRecord({ status: 'archived' });
    const personal = makeRecord();
    personal.deck.kind = 'personal';
    const byDefault = makeRecord();
    byDefault.deck.isDefault = true;

    for (const record of [null, privateCard, personal, byDefault]) {
      expect(await setup(record).service.publicTarget(ITEM_ID)).toBeNull();
    }
    expect(await setup(makeRecord()).service.publicTarget('not-a-uuid')).toBeNull();
  });

  it('ogImageFor uses the share image, or the private one for hidden cards', async () => {
    expect(await setup(makeRecord()).service.ogImageFor(ITEM_ID)).toMatch(
      /^https:\/\/res\.cloudinary\.com\/demo\//,
    );
    expect(await setup(null).service.ogImageFor(ITEM_ID)).toBe(`${ORIGIN}/og/private.png`);
  });

  it('imageUrl needs a media store', () => {
    expect(setup(null).service.imageUrl('a/b', 'w_10')).toContain('/demo/');
    expect(setup(null, { store: null }).service.imageUrl('a/b', 'w_10')).toBeNull();
  });
});

describe('share service — analytics (D257)', () => {
  it('adds the share-preview tracker only when analytics is on', async () => {
    const off = await setup(null).service.sharePage(ITEM_ID);
    expect(off).not.toMatch(/<script/i);

    const on = await setup(makeRecord(), {
      analytics: { siteId: 'site-1', host: 'gobbit.example' },
    }).service.sharePage(ITEM_ID);
    expect(on).toContain('data-pattern="/s/:item" data-screen="Share preview"');
    // 035 (D264): only the consent-aware loader; it injects Umami's tag itself.
    expect(on).toContain('<script defer src="/analytics/page.js" data-website-id="site-1"');
    expect(on).not.toContain('/stats/script.js');
    expect(on).not.toContain('data-do-not-track');
    expect(on.match(/<script[^>]*>/g)?.join('')).not.toContain(ITEM_ID);
  });
});

describe('share service — invite page language (054 D495)', () => {
  const waiting = {
    state: 'waiting',
    deckName: 'Family',
    inviterName: 'Dana',
    role: 'editor',
  } as const;
  const hebrew = /[\u{590}-\u{5FF}]/u;
  const meta = (html: string, key: string) =>
    new RegExp(`(?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1] ?? '';

  it('renders a waiting Hebrew link as Hebrew, right to left', () => {
    const html = setup(null).service.invitePage({ ...waiting, language: 'he' }, 'tok');
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('<meta property="og:locale" content="he_IL">');
    expect(html).toMatch(/<title>[^<]*Family[^<]*<\/title>/);
    for (const text of [
      /<title>([^<]*)</.exec(html)![1],
      meta(html, 'og:title'),
      meta(html, 'og:description'),
    ]) {
      expect(text).toMatch(hebrew);
    }
    expect(meta(html, 'og:description')).toContain('Dana');
    const open = /<p><a href="[^"]*">([^<]*)<\/a><\/p>/.exec(html)![1];
    expect(open).toMatch(hebrew);
    expect(html).not.toContain('Open in Gobbit');
    expect(html).not.toContain('invited you as');
  });

  it('keeps the English page byte-identical', () => {
    const en = setup(null).service.invitePage(waiting, 'tok');
    expect(setup(null).service.invitePage({ ...waiting, language: 'en' }, 'tok')).toBe(en);
    expect(en).toBe(
      [
        '<!doctype html>',
        '<html lang="en">',
        '<head>',
        '<meta charset="utf-8">',
        '<title>Join Family on Gobbit</title>',
        '<meta name="robots" content="noindex">',
        '<meta name="description" content="Dana invited you as Editor">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Gobbit">',
        '<meta property="og:title" content="Join Family on Gobbit">',
        '<meta property="og:description" content="Dana invited you as Editor">',
        `<meta property="og:url" content="${ORIGIN}/s/invite">`,
        en.match(/<meta property="og:image" content="[^"]*">/)![0],
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:locale" content="en_US">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="Join Family on Gobbit">',
        '<meta name="twitter:description" content="Dana invited you as Editor">',
        en.match(/<meta name="twitter:image" content="[^"]*">/)![0],
        `<link rel="canonical" href="${ORIGIN}/s/invite">`,
        '<meta http-equiv="refresh" content="0;url=/join?t=tok">',
        '</head>',
        '<body>',
        '<p><a href="/join?t=tok">Open in Gobbit</a></p>',
        '</body>',
        '</html>',
      ].join('\n'),
    );
  });

  it('keeps every gone link English, even when a language is present', () => {
    const gone = setup(null).service.invitePage({ state: 'used', language: 'he' }, 'tok');
    expect(gone).toBe(setup(null).service.invitePage({ state: 'used' }, 'tok'));
    expect(gone).toContain('<html lang="en">');
    expect(gone).toContain('A Gobbit invite');
  });

  it('leaves /s/:itemId in English', async () => {
    const html = await setup(null).service.sharePage(ITEM_ID);
    expect(html).toContain('<html lang="en">');
    expect(html).not.toContain('dir=');
    expect(html).toContain('Open in Gobbit');
  });
});

describe('invitePage on staging', () => {
  it('suffixes the Gobbit <title>', () => {
    const { service } = setup(null, { origin: 'https://gobbit.niranhome.win' });
    const html = service.invitePage({ state: 'used' }, 'tok');
    expect(html).toContain('<title>A Gobbit invite (staging)</title>');
    expect(html.slice(html.indexOf('<body'))).not.toContain('(staging)');
  });
});
