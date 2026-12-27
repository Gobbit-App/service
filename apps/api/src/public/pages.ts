import {
  htmlLang,
  ogLocale,
  SEARCH_Q_MAX,
  textDirection,
  type PublicCategory,
  type PublicDeck,
  type PublicItem,
} from '@gobbit/shared';
import { frameOf, type Language } from '@gobbit/shared/i18n';
import { REPORT_NOTE_MAX, REPORT_REASONS } from '@gobbit/shared/reports';
import { PUBLIC_SCREENS } from '@gobbit/shared/analytics';
import { toPlainText } from '../rich-text/plain-text';
import { excerpt, OG_DESCRIPTION_MAX } from '../share/excerpt';
import { withPage, type AnalyticsConfig } from './analytics';
import { h, type Html } from './html';
import { FORM_CSS } from './landing-styles';
import { consentOpenButton } from './consent-banner';
import { eventSummary } from './event-summary';
import { layout, SITE_NAME, type PageHead } from './layout';
import { PAGE_COPY } from './page-copy';
import {
  openInAppPath,
  PRIVACY_PATH,
  publicPath,
  publicUrl,
  signInPath,
  type PageTarget,
} from './public-url';
import { renderItem, type ImageUrlFor, type MediaUrlFor } from './render-item';

/** D177: cards per deck or category page. */
export const PUBLIC_PAGE_SIZE = 20;

/** Excerpt length of a card in a list. */
const LIST_EXCERPT_MAX = 160;

/** Per-request facts every page needs. */
export type PageContext = {
  /** Public origin (`APP_URL`), no trailing slash. */
  origin: string;
  /** D179: `noindex` for shared decks. */
  robots: PageHead['robots'];
  /** D178: a member who asked for `?view=public` sees a note. */
  publicViewNote: boolean;
  imageUrl: ImageUrlFor;
  /** 045 (D397): PDF pages and originals, video and audio renditions; absent → not rendered. */
  mediaUrl?: MediaUrlFor;
  /** Absolute URL of the static site image (deck and category pages). */
  siteImage: string;
  /** D257: set when analytics is on; each page adds its own screen. Error pages never get it. */
  analytics?: AnalyticsConfig;
  /** D494: the deck's chrome language; absent = English. */
  language?: Language;
  /** 062: served on the deck's own host, so links drop the `/p/<slug>` prefix. */
  deckHost?: boolean;
  /** 062: the main site's origin (`APP_URL`), for the white-label footer's links. */
  mainUrl?: string;
};

const urlOf = (ctx: PageContext, target: PageTarget) =>
  publicUrl({ url: ctx.origin, deckHost: !!ctx.deckHost }, target);

type DeckRef = Pick<PublicDeck, 'slug' | 'name'>;

/** D494: a Hebrew deck sets the frame itself; any other deck follows its content. */
function frameFor(
  ctx: PageContext,
  text: string,
): Pick<PageHead, 'lang' | 'dir' | 'locale' | 'language'> {
  const language = ctx.language ?? 'en';
  if (language === 'he') {
    const { lang, dir, locale } = frameOf('he');
    return { lang, dir, locale, language };
  }
  return { lang: htmlLang(text), dir: textDirection(text), locale: ogLocale(text), language };
}

/** 062: on a deck's own host the deck is the site. */
const siteOf = (ctx: PageContext, deck: DeckRef) =>
  ctx.deckHost ? { siteName: deck.name, ...(ctx.mainUrl && { mainUrl: ctx.mainUrl }) } : {};

const copyOf = (ctx: Pick<PageContext, 'language'>) => PAGE_COPY[ctx.language ?? 'en'];

/** A name in a Hebrew page keeps its own direction; English output stays unwrapped. */
function name(ctx: PageContext, value: string): Html | string {
  return ctx.language === 'he' ? h`<bdi>${value}</bdi>` : value;
}

/** A sentence with names: Hebrew puts each name in <bdi> after its prefix, English is plain text. */
function sentence<K extends string>(
  ctx: Pick<PageContext, 'language'>,
  fn: (p: Record<K, string>) => string,
  names: Record<K, string>,
): Html | string {
  if (ctx.language !== 'he') return fn(names);
  const marks = Object.fromEntries(Object.keys(names).map((k) => [k, `\x01${k}\x01`]));
  const parts = fn(marks as Record<K, string>).split('\x01');
  return h`${parts.map((s, i) => (i % 2 ? h`<bdi>${names[s as K]}</bdi>` : s))}`;
}

function publicViewNote(ctx: PageContext): Html | string {
  return ctx.publicViewNote ? h`<p class="note">${copyOf(ctx).page.publicViewNote}</p>` : '';
}

const openInAppLabel = (ctx: Pick<PageContext, 'language'>) =>
  sentence(ctx, copyOf(ctx).page.openInApp, { site: SITE_NAME });

/** The page footer (a deck host's white-label footer already has the privacy link); D264's "Analytics" button when analytics is on. */
function openInApp(ctx: PageContext, target: PageTarget): Html {
  return h`<footer><a href="${openInAppPath(target)}">${openInAppLabel(ctx)}</a>${ctx.deckHost ? '' : h` · <a href="${PRIVACY_PATH}">${copyOf(ctx).page.privacy}</a>`}${ctx.analytics ? h` ${consentOpenButton()}` : ''}</footer>`;
}

/** D182: a plain GET form, so search works without JavaScript. */
function searchForm(ctx: PageContext, deck: DeckRef, q = ''): Html {
  const c = copyOf(ctx).page;
  return h`<form class="search" method="get" action="${publicPath({ kind: 'search', slug: deck.slug, q: '' }, ctx.deckHost)}" role="search">
<input type="search" name="q" value="${q}" maxlength="${SEARCH_Q_MAX}" required aria-label="${c.searchLabel({ deck: deck.name })}" placeholder="${c.searchPlaceholder}">
<button type="submit">${c.searchButton}</button>
</form>`;
}

function cardList(ctx: PageContext, deck: DeckRef, items: PublicItem[], empty?: string): Html {
  if (items.length === 0) return h`<p class="muted">${empty ?? copyOf(ctx).page.noCards}</p>`;
  return h`<ul class="cards">${items.map((item) => {
    const summary =
      eventSummary(item, undefined, ctx.language) ?? excerpt(item.body, LIST_EXCERPT_MAX);
    return h`<li><a class="title" href="${publicPath({ kind: 'item', slug: deck.slug, itemId: item.id }, ctx.deckHost)}">${name(ctx, item.title)}</a>
${summary ? h`<div class="muted">${summary}</div>` : ''}</li>`;
  })}</ul>`;
}

function pager(ctx: PageContext, path: string, nextCursor: string | null): Html | string {
  return nextCursor
    ? h`<p class="pager"><a href="${path}?cursor=${encodeURIComponent(nextCursor)}" rel="next">${copyOf(ctx).page.older}</a></p>`
    : '';
}

export type DeckPageModel = { deck: PublicDeck; items: PublicItem[]; nextCursor: string | null };

export function deckPage(ctx: PageContext, { deck, items, nextCursor }: DeckPageModel): string {
  const target: PageTarget = { kind: 'deck', slug: deck.slug };
  const description = excerpt(
    `${deck.name}: ${deck.categories.map((c) => c.name).join(', ')}`,
    OG_DESCRIPTION_MAX,
  );
  const head: PageHead = {
    title: deck.name,
    description,
    canonical: urlOf(ctx, target),
    image: ctx.siteImage,
    ogType: 'website',
    robots: ctx.robots,
    ...siteOf(ctx, deck),
    ...frameFor(ctx, deck.name),
    analytics: withPage(ctx.analytics, PUBLIC_SCREENS.deck, ctx.deckHost ? ctx.origin : undefined),
  };
  return layout(
    head,
    h`${publicViewNote(ctx)}<h1>${name(ctx, deck.name)}</h1>
${searchForm(ctx, deck)}
<nav class="cats" aria-label="${copyOf(ctx).page.categories}">${deck.categories.map(
      (c) =>
        h`<a href="${publicPath({ kind: 'category', slug: deck.slug, category: c.slug }, ctx.deckHost)}">${name(ctx, c.name)} <span class="muted">${c.itemCount}</span></a>`,
    )}</nav>
${cardList(ctx, deck, items)}
${pager(ctx, publicPath(target, ctx.deckHost), nextCursor)}
${openInApp(ctx, target)}`,
  );
}

export type CategoryPageModel = {
  deck: DeckRef;
  category: PublicCategory;
  items: PublicItem[];
  nextCursor: string | null;
};

export function categoryPage(
  ctx: PageContext,
  { deck, category, items, nextCursor }: CategoryPageModel,
): string {
  const target: PageTarget = { kind: 'category', slug: deck.slug, category: category.slug };
  const head: PageHead = {
    title: `${category.name} · ${deck.name}`,
    description: excerpt(
      copyOf(ctx).page.categoryDescription({ category: category.name, deck: deck.name }),
      OG_DESCRIPTION_MAX,
    ),
    canonical: urlOf(ctx, target),
    image: ctx.siteImage,
    ogType: 'website',
    robots: ctx.robots,
    ...siteOf(ctx, deck),
    ...frameFor(ctx, `${category.name} ${deck.name}`),
    analytics: withPage(
      ctx.analytics,
      PUBLIC_SCREENS.category,
      ctx.deckHost ? ctx.origin : undefined,
    ),
  };
  return layout(
    head,
    h`${publicViewNote(ctx)}<p class="muted"><a href="${publicPath({ kind: 'deck', slug: deck.slug }, ctx.deckHost)}">${name(ctx, deck.name)}</a></p>
<h1>${name(ctx, category.name)}</h1>
${searchForm(ctx, deck)}
${cardList(ctx, deck, items)}
${pager(ctx, publicPath(target, ctx.deckHost), nextCursor)}
${openInApp(ctx, target)}`,
  );
}

export type ItemPageModel = {
  deck: DeckRef;
  item: PublicItem;
  ogImage: string;
  /** 064: visitors may report this card (communal decks). Never carries report data. */
  reportable?: boolean;
};

/** 064: the report form's path, also the card page's link to it. */
export function reportPath(slug: string, itemId: string, deckHost?: boolean): string {
  return `${publicPath({ kind: 'item', slug, itemId }, deckHost)}/report`;
}

export function itemPage(
  ctx: PageContext,
  { deck, item, ogImage, reportable }: ItemPageModel,
): string {
  const target: PageTarget = { kind: 'item', slug: deck.slug, itemId: item.id };
  const head: PageHead = {
    title: item.title,
    description:
      eventSummary(item, undefined, ctx.language) ??
      (excerpt(item.body, OG_DESCRIPTION_MAX) || item.title),
    canonical: urlOf(ctx, target),
    image: ogImage,
    ogType: 'article',
    robots: ctx.robots,
    ...siteOf(ctx, deck),
    ...frameFor(ctx, `${item.title} ${toPlainText(item.body)}`),
    analytics: withPage(ctx.analytics, PUBLIC_SCREENS.item, ctx.deckHost ? ctx.origin : undefined),
  };
  return layout(
    head,
    h`${publicViewNote(ctx)}<p class="muted"><a href="${publicPath({ kind: 'deck', slug: deck.slug }, ctx.deckHost)}">${name(ctx, deck.name)}</a></p>
${renderItem(item, ctx.imageUrl, ctx.mediaUrl, ctx.language)}
${
  item.categories.length > 0
    ? h`<nav class="cats" aria-label="${copyOf(ctx).page.categories}">${item.categories.map(
        (c) =>
          h`<a href="${publicPath({ kind: 'category', slug: deck.slug, category: c.slug }, ctx.deckHost)}">${name(ctx, c.name)}</a>`,
      )}</nav>`
    : ''
}
${
  reportable
    ? h`<p class="muted"><a href="${reportPath(deck.slug, item.id, ctx.deckHost)}" rel="nofollow">${copyOf(ctx).report.link}</a></p>`
    : ''
}
${openInApp(ctx, target)}`,
  );
}

export type ReportPageModel = {
  deck: DeckRef;
  item: PublicItem;
  sent?: boolean;
  values?: { reason: string; note: string };
  errors?: { reason?: 'missing'; note?: 'required' | 'too_long' };
};

function reportForm(ctx: PageContext, model: ReportPageModel): Html {
  const c = copyOf(ctx).report;
  const { deck, item, values, errors = {} } = model;
  const noteError =
    errors.note === 'too_long' ? c.noteTooLong({ max: REPORT_NOTE_MAX }) : c.addNote;
  const invalid = (id: string) => h` aria-invalid="true" aria-describedby="${id}"`;
  return h`<form class="join" method="post" action="${reportPath(deck.slug, item.id, ctx.deckHost)}">
${errors.reason || errors.note ? h`<p class="notice" role="alert">${c.formError}</p>` : ''}
<fieldset${errors.reason ? invalid('reason-error') : ''}>
<legend>${c.reasonLegend}</legend>
${REPORT_REASONS.map(
  (reason) =>
    h`<label class="choice"><input type="radio" name="reason" value="${reason}" required${values?.reason === reason ? h` checked` : ''}> ${c.reasons[reason]}</label>`,
)}
${errors.reason ? h`<p class="error" id="reason-error">${c.chooseReason}</p>` : ''}
</fieldset>
<label class="field">${c.note}
<textarea name="note" maxlength="${REPORT_NOTE_MAX}" rows="3" dir="auto"${errors.note ? invalid('note-error') : ''}>${values?.note ?? ''}</textarea>
${errors.note ? h`<p class="error" id="note-error">${noteError}</p>` : ''}
</label>
<div class="hp" aria-hidden="true"><label>${c.honeypot} <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
<p class="muted">${c.privacy}</p>
<button type="submit">${c.send}</button>
</form>`;
}

/** 064 (D638): the report form, and with `sent` its thank-you page. Always `noindex`. */
export function reportPage(ctx: PageContext, model: ReportPageModel): string {
  const { deck, item, sent } = model;
  const c = copyOf(ctx).report;
  const target: PageTarget = { kind: 'item', slug: deck.slug, itemId: item.id };
  const title = sent ? c.sentTitle : c.title;
  const head: PageHead = {
    title: `${title} · ${deck.name}`,
    description: c.privacy,
    ogType: 'website',
    robots: 'noindex',
    ...siteOf(ctx, deck),
    ...frameFor(ctx, `${item.title} ${deck.name}`),
    analytics: withPage(
      ctx.analytics,
      PUBLIC_SCREENS.report,
      ctx.deckHost ? ctx.origin : undefined,
    ),
  };
  const card = publicPath(target, ctx.deckHost);
  return layout(
    head,
    h`<h1>${title}</h1>
${
  sent
    ? h`<p role="status">${c.sentMessage}</p><p><a href="${card}">${c.back}</a></p>`
    : h`<p><a href="${card}">${name(ctx, item.title)}</a></p>
${reportForm(ctx, model)}`
}
${openInApp(ctx, target)}`,
    { css: FORM_CSS },
  );
}

/** 064: past a visitor report limit; English unless the card is one a visitor can see. */
export function reportLimitedPage(language: Language = 'en'): string {
  const { limitedTitle, limitedMessage } = PAGE_COPY[language].report;
  return messagePage(limitedTitle, limitedMessage, language);
}

export type SearchPageModel = {
  deck: DeckRef;
  /** Trimmed query; empty → the form alone. */
  q: string;
  items: PublicItem[];
  /** Whether the meaning arm ran; false → "text matches only". */
  semantic: boolean;
};

/** D182: `/p/{slug}/search`. Always `noindex` (queries are unbounded). */
export function searchPage(
  ctx: PageContext,
  { deck, q, items, semantic }: SearchPageModel,
): string {
  const target: PageTarget = { kind: 'search', slug: deck.slug, q };
  const c = copyOf(ctx).page;
  const title = q ? `${q} · ${deck.name}` : c.searchTitle({ deck: deck.name });
  const head: PageHead = {
    title,
    description: excerpt(c.searchDescription({ deck: deck.name }), OG_DESCRIPTION_MAX),
    image: ctx.siteImage,
    ogType: 'website',
    robots: 'noindex',
    ...siteOf(ctx, deck),
    ...frameFor(ctx, `${q} ${deck.name}`),
    analytics: withPage(
      ctx.analytics,
      PUBLIC_SCREENS.search,
      ctx.deckHost ? ctx.origin : undefined,
    ),
  };
  return layout(
    head,
    h`${publicViewNote(ctx)}<p class="muted"><a href="${publicPath({ kind: 'deck', slug: deck.slug }, ctx.deckHost)}">${name(ctx, deck.name)}</a></p>
<h1>${c.searchHeading}</h1>
${searchForm(ctx, deck, q)}
${
  q
    ? h`${semantic ? '' : h`<p class="muted">${c.textMatchesOnly}</p>`}
${cardList(ctx, deck, items, c.noMatches)}`
    : ''
}
${openInApp(ctx, target)}`,
  );
}

export function messagePage(
  title: string,
  message: string,
  language: Language = 'en',
  action: Html | string = '',
): string {
  return layout(
    {
      title,
      description: message,
      ogType: 'website',
      robots: 'noindex',
      lang: frameOf(language).lang,
      dir: frameOf(language).dir,
      locale: frameOf(language).locale,
    },
    h`<h1>${title}</h1><p>${message}</p>${action}<p><a href="/">${SITE_NAME}</a></p>`,
  );
}

/**
 * One page for every "not public" reason, so it leaks nothing (D174). `next`: the path a member
 * returns to after signing in; it only repeats what was asked for.
 */
export function notFoundPage(language: Language = 'en', next?: string): string {
  const { notFoundTitle, notFoundMessage } = PAGE_COPY[language].page;
  const signIn =
    next && h`<p><a href="${signInPath(next)}">${openInAppLabel({ language })}</a></p>`;
  return messagePage(notFoundTitle, notFoundMessage, language, signIn);
}

export function rateLimitedPage(): string {
  return messagePage('Too many requests', 'Please wait a little and try again.');
}

export function badRequestPage(language: Language = 'en'): string {
  const { badRequestTitle, badRequestMessage } = PAGE_COPY[language].page;
  return messagePage(badRequestTitle, badRequestMessage, language);
}
