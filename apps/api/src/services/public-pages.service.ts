import {
  decodeCursor,
  InvalidCursorError,
  PUBLIC_SEARCH_LIMIT_DEFAULT,
  SEARCH_Q_MAX,
} from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import type { CurrentUser } from '../types';
import type { DecksRepo } from '../repositories/decks.repo';
import type { SitemapRepo } from '../repositories/sitemap.repo';
import { resolveRole, type MembershipLookup } from '../access/authorize';
import type { ShareService } from '../share/share.service';
import type { AnalyticsConfig } from '../public/analytics';
import type { PageCache } from '../public/page-cache';
import { countPageCache, pageCacheKey } from '../public/page-cache';
import {
  categoryPage,
  deckPage,
  itemPage,
  PUBLIC_PAGE_SIZE,
  reportLimitedPage,
  reportPage,
  reportPath,
  searchPage,
  type PageContext,
} from '../public/pages';
import { appPath, publicPath, publicUrl, type PageTarget } from '../public/public-url';
import {
  badRequest,
  htmlPage,
  notFound,
  PAGE_CACHE_CONTROL,
  PRIVATE_CACHE_CONTROL,
  redirect,
  SEARCH_PAGE_CACHE_CONTROL,
  type PageResponse,
} from '../public/responses';
import { robotsFor, robotsTxt, sitemapXml, type SitemapEntry } from '../public/seo';
import { isPublicDeck, type PublicDeckRow, type PublicDeckService } from './public-deck.service';
import type { ReportsService, VisitorOutcome } from './reports.service';
import type { SearchService } from './search.service';

/** Who is asking and how (D178). */
export type PageRequest = {
  user?: CurrentUser;
  /** `?view=public`: a member who wants the stranger's page. */
  view?: string;
  /** `?cursor=` of deck and category pages. */
  cursor?: string;
  /** `?q=` of the search page (D182). */
  q?: string;
  /** 062: set on a deck's own host; the origin built from the stored hostname. */
  hostOrigin?: string;
};

/** How a request is answered once the deck is known. */
type Audience = 'stranger' | 'member' | 'member-public-view';

export function createPublicPagesService({
  publicDecks,
  reports,
  decks,
  memberships,
  sitemap,
  share,
  cache,
  search,
  analytics,
}: {
  publicDecks: Pick<PublicDeckService, 'summaryFor' | 'listFor' | 'itemById'>;
  reports: Pick<ReportsService, 'visitorForm'>;
  decks: Pick<DecksRepo, 'findBySlug'>;
  memberships: MembershipLookup;
  sitemap: SitemapRepo;
  share: Pick<ShareService, 'ogImageFor' | 'imageUrl' | 'mediaUrl' | 'siteImageUrl' | 'origin'>;
  cache: PageCache;
  search: Pick<SearchService, 'retrievePublic'>;
  /** D257: the tracker for public pages; undefined = analytics off. */
  analytics?: AnalyticsConfig;
}) {
  const origin = share.origin;

  /** D178: any role on the deck makes the caller a member. */
  async function audienceOf(deck: PublicDeckRow, req: PageRequest): Promise<Audience> {
    const { user } = req;
    if (!user) return 'stranger';
    const membership =
      deck.ownerAccountId === user.accountId
        ? null
        : await memberships.findActive(deck.id, user.id);
    if (!resolveRole(user, deck, membership)) return 'stranger';
    return req.view === 'public' ? 'member-public-view' : 'member';
  }

  function contextFor(deck: PublicDeckRow, audience: Audience, hostOrigin?: string): PageContext {
    return {
      origin: hostOrigin ?? origin,
      deckHost: !!hostOrigin,
      mainUrl: origin,
      robots: robotsFor(deck),
      publicViewNote: audience === 'member-public-view',
      imageUrl: share.imageUrl,
      mediaUrl: share.mediaUrl,
      siteImage: share.siteImageUrl,
      analytics,
      language: deck.language as Language, // DB check allows only en/he
    };
  }

  /** On a deck's host the 404 links to a sign-in that returns to the page asked for. */
  const missing = (req: PageRequest, target: PageTarget, language?: Language) =>
    notFound(language, req.hostOrigin ? publicPath(target, true) : undefined);

  /**
   * Member redirect, cache lookup, render, cache store. `render` returns null for "not public"
   * (unknown category), which answers the 404 page.
   */
  async function answer(
    deck: PublicDeckRow,
    target: PageTarget,
    req: PageRequest,
    cacheKey: string,
    render: (ctx: PageContext) => Promise<string | null>,
  ): Promise<PageResponse> {
    const audience = await audienceOf(deck, req);
    if (audience === 'member') return redirect(302, appPath(target), PRIVATE_CACHE_CONTROL);
    const contextOf = (a: Audience) => contextFor(deck, a, req.hostOrigin);

    const language = deck.language as Language;
    const noindex = robotsFor(deck) === 'noindex';
    if (audience === 'member-public-view') {
      const html = await render(contextOf(audience));
      return html === null
        ? missing(req, target, language)
        : htmlPage(html, PRIVATE_CACHE_CONTROL, noindex);
    }

    const cached = cache.get(deck.id, cacheKey);
    countPageCache(cached ? 'hit' : 'miss');
    if (cached) return cached;

    const html = await render(contextOf(audience));
    if (html === null) return missing(req, target, language);
    const page = htmlPage(html, PAGE_CACHE_CONTROL, noindex);
    cache.set(deck.id, cacheKey, { status: 200, html: page.html, headers: page.headers });
    return page;
  }

  async function publicDeckBySlug(slug: string): Promise<PublicDeckRow | null> {
    const deck = await decks.findBySlug(slug);
    return isPublicDeck(deck) ? deck : null;
  }

  const keyOf = (target: PageTarget, req: PageRequest) =>
    pageCacheKey(publicPath(target, !!req.hostOrigin), { cursor: req.cursor }, req.hostOrigin);

  function validCursor(cursor: string | undefined): boolean {
    if (cursor === undefined) return true;
    try {
      decodeCursor(cursor);
      return true;
    } catch (err) {
      if (err instanceof InvalidCursorError) return false;
      throw err;
    }
  }

  return {
    /** `GET /p/{slug}` */
    async deckPage(slug: string, req: PageRequest): Promise<PageResponse> {
      const deck = await publicDeckBySlug(slug);
      if (!deck)
        return req.hostOrigin ? redirect(302, '/sign-in', PRIVATE_CACHE_CONTROL) : notFound();
      if (!validCursor(req.cursor)) return badRequest(deck.language as Language);

      const target: PageTarget = { kind: 'deck', slug: deck.slug };
      const key = keyOf(target, req);
      return await answer(deck, target, req, key, async (ctx) => {
        const [summary, page] = await Promise.all([
          publicDecks.summaryFor(deck),
          publicDecks.listFor(deck, { cursor: req.cursor, limit: PUBLIC_PAGE_SIZE }),
        ]);
        return deckPage(ctx, { deck: summary, items: page.data, nextCursor: page.nextCursor });
      });
    },

    /** `GET /p/{slug}/c/{category}` */
    async categoryPage(
      slug: string,
      categorySlug: string,
      req: PageRequest,
    ): Promise<PageResponse> {
      const deck = await publicDeckBySlug(slug);
      if (!deck) return missing(req, { kind: 'category', slug, category: categorySlug });
      if (!validCursor(req.cursor)) return badRequest(deck.language as Language);

      const target: PageTarget = { kind: 'category', slug: deck.slug, category: categorySlug };
      const key = keyOf(target, req);
      return await answer(deck, target, req, key, async (ctx) => {
        const summary = await publicDecks.summaryFor(deck);
        const category = summary.categories.find((c) => c.slug === categorySlug);
        if (!category) return null;
        const page = await publicDecks.listFor(deck, {
          category: category.slug,
          cursor: req.cursor,
          limit: PUBLIC_PAGE_SIZE,
        });
        return categoryPage(ctx, {
          deck: summary,
          category,
          items: page.data,
          nextCursor: page.nextCursor,
        });
      });
    },

    /** `GET /p/{slug}/i/{itemId}`: the card id decides; another slug → 301 to the current one. */
    async itemPage(slug: string, itemId: string, req: PageRequest): Promise<PageResponse> {
      const found = await publicDecks.itemById(itemId);
      if (!found) return missing(req, { kind: 'item', slug, itemId });
      const { deck, item } = found;

      const target: PageTarget = { kind: 'item', slug: deck.slug, itemId: item.id };
      if (deck.slug !== slug) {
        return req.hostOrigin
          ? missing(req, { ...target, itemId })
          : redirect(301, publicPath(target), PAGE_CACHE_CONTROL);
      }

      return await answer(deck, target, req, keyOf(target, req), async (ctx) =>
        itemPage(ctx, {
          deck,
          item,
          ogImage: await share.ogImageFor(item.id),
          reportable: deck.kind === 'communal',
        }),
      );
    },

    /**
     * 064: `GET …/i/{itemId}/report` (`sent`: the thank-you page). Visibility, slug handling and
     * the member redirect are the card page's; nothing here is cached.
     */
    async reportForm(
      slug: string,
      itemId: string,
      req: PageRequest,
      sent: boolean,
    ): Promise<PageResponse> {
      const found = await reports.visitorForm(itemId);
      if (!found) return notFound();
      const { deck, item } = found;
      if (deck.slug !== slug) {
        if (req.hostOrigin) return notFound();
        const current = reportPath(deck.slug, item.id);
        return redirect(301, sent ? `${current}?sent=1` : current, PRIVATE_CACHE_CONTROL);
      }
      const audience = await audienceOf(deck, req);
      if (audience === 'member') {
        const target: PageTarget = { kind: 'item', slug: deck.slug, itemId: item.id };
        return redirect(302, appPath(target), PRIVATE_CACHE_CONTROL);
      }
      const ctx = contextFor(deck, audience, req.hostOrigin);
      return htmlPage(reportPage(ctx, { deck, item, sent }), 'no-store', true);
    },

    /** 064: the pages a refused `POST …/report` answers with. */
    reportRefused(
      outcome: Exclude<VisitorOutcome, { kind: 'sent' }>,
      hostOrigin?: string,
    ): PageResponse {
      if (outcome.kind === 'not_found') return notFound();
      if (outcome.kind === 'limited') {
        const language = outcome.card?.deck.language as Language | undefined;
        return {
          status: 429,
          html: reportLimitedPage(language),
          headers: {
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex',
            ...(outcome.retryAfterSeconds && {
              'Retry-After': String(outcome.retryAfterSeconds),
            }),
          },
        };
      }
      const { card, values, errors } = outcome;
      const ctx = contextFor(card.deck, 'stranger', hostOrigin);
      const html = reportPage(ctx, { ...card, values, errors });
      return { ...htmlPage(html, 'no-store', true), status: 400 };
    },

    /**
     * D182: `GET /p/{slug}/search?q=`. Public cards only, always `noindex`, never in the page
     * cache (queries are unbounded); members go to the app's search. `ip` keys the anonymous
     * embedding budgets.
     */
    async searchPage(slug: string, req: PageRequest, ip: string): Promise<PageResponse> {
      const deck = await publicDeckBySlug(slug);
      const q = (req.q ?? '').trim();
      if (!deck) return missing(req, { kind: 'search', slug, q });
      if ([...q].length > SEARCH_Q_MAX) return badRequest(deck.language as Language);

      const audience = await audienceOf(deck, req);
      const target: PageTarget = { kind: 'search', slug: deck.slug, q };
      if (audience === 'member') return redirect(302, appPath(target), PRIVATE_CACHE_CONTROL);

      const results = q
        ? await search.retrievePublic(deck, q, PUBLIC_SEARCH_LIMIT_DEFAULT, ip)
        : { data: [], semantic: true };
      const html = searchPage(contextFor(deck, audience, req.hostOrigin), {
        deck,
        q,
        items: results.data.map((hit) => hit.item),
        semantic: results.semantic,
      });
      const cacheControl =
        audience === 'member-public-view' ? PRIVATE_CACHE_CONTROL : SEARCH_PAGE_CACHE_CONTROL;
      return htmlPage(html, cacheControl, true);
    },

    /** D179: communal public decks, their public categories and cards. */
    async sitemap(host?: { origin: string; slug: string }): Promise<string> {
      const entries: SitemapEntry[] = [];
      const o = host ? { url: host.origin, deckHost: true } : origin;
      const decksListed = (await sitemap.communalPublicDecks(!host)).filter(
        (d) => !host || d.slug === host.slug,
      );
      for (const deck of decksListed) {
        const [cats, cards] = await Promise.all([
          sitemap.publicCategories(deck.id),
          sitemap.publicItems(deck.id),
        ]);
        const newest = cards.reduce<Date | null>(
          (max, c) => (max && max >= c.updatedAt ? max : c.updatedAt),
          null,
        );
        entries.push({
          loc: publicUrl(o, { kind: 'deck', slug: deck.slug }),
          lastmod: newest,
        });
        for (const cat of cats) {
          entries.push({
            loc: publicUrl(o, { kind: 'category', slug: deck.slug, category: cat.slug }),
            lastmod: cat.lastmod,
          });
        }
        for (const card of cards) {
          entries.push({
            loc: publicUrl(o, { kind: 'item', slug: deck.slug, itemId: card.id }),
            lastmod: card.updatedAt,
          });
        }
      }
      return sitemapXml(host?.origin ?? origin, entries, !host);
    },

    robots(hostOrigin?: string): string {
      return robotsTxt(hostOrigin ?? origin);
    },
  };
}

export type PublicPagesService = ReturnType<typeof createPublicPagesService>;
