import type { Language } from '@gobbit/shared/i18n';
import { analyticsTag, type AnalyticsHead } from './analytics';
import { CONSENT_CSS, consentBanner } from './consent-banner';
import { h, raw, type Html } from './html';
import { PUBLIC_PAGE_CSS } from './styles';

/** D177: everything the `<head>` of a public page needs. */
export type PageHead = {
  title: string;
  description: string;
  /** Absolute canonical URL; also og:url. Absent on error pages. */
  canonical?: string;
  /** Absolute image URL for og:image / twitter:image. */
  image?: string;
  /** og:image:width / og:image:height, for static images of a known size (030). */
  imageSize?: { width: number; height: number };
  ogType: 'website' | 'article';
  locale: string;
  lang: string;
  dir: 'ltr' | 'rtl';
  /** D494: the deck's chrome language for the consent dialog and tag; absent = English. */
  language?: Language;
  /** D179: shared decks and error pages are `noindex`. */
  robots: 'index' | 'noindex';
  /** 062: the deck's name on its own host; absent = Gobbit. */
  siteName?: string;
  /** 062 (D610): on a deck host, the main site's origin for "Powered by Gobbit", privacy and take-down. */
  mainUrl?: string;
  /** D232/D264: the consent-aware analytics loader and banner; only when configured. */
  analytics?: AnalyticsHead;
};

/** Site name in og:site_name and the page header. */
export const SITE_NAME = 'Gobbit';
/** D321: the chimney-less logo tile, for small header sizes (the favicon file). */
export const BRAND_ICON_PATH = '/favicon.svg';

/** FR-019: no dedicated privacy or take-down page exists yet (E7a/E9), so both link the main site's landing. */
const MAIN_SITE_PATH = '/welcome';

const FOOTER_COPY: Record<Language, { powered: string; privacy: string; takedown: string }> = {
  en: { powered: 'Powered by Gobbit', privacy: 'Privacy', takedown: 'Take-down requests' },
  he: { powered: 'מופעל על ידי Gobbit', privacy: 'פרטיות', takedown: 'בקשות הסרה' },
};

/** Page-specific additions to the shell (030's landing page). */
export type LayoutOptions = {
  /** Appended to `PUBLIC_PAGE_CSS`; trusted constant CSS only. */
  css?: string;
  /** A link on the end side of the site header, built with `h`. */
  headerLink?: Html;
};

/**
 * D177: the HTML shell. One inline stylesheet, no inline script (D264's first-party `page.js` and
 * its hidden consent banner only when analytics is configured), every value escaped by `h`.
 * `main` is pre-rendered markup built with `h`.
 */
export function layout(head: PageHead, main: Html, opts: LayoutOptions = {}): string {
  return h`<!doctype html>
<html lang="${head.lang}" dir="${head.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${head.title}</title>
<meta name="description" content="${head.description}">
${head.canonical ? h`<link rel="canonical" href="${head.canonical}">` : ''}
<meta property="og:site_name" content="${head.siteName ?? SITE_NAME}">
<meta property="og:type" content="${head.ogType}">
<meta property="og:title" content="${head.title}">
<meta property="og:description" content="${head.description}">
${head.canonical ? h`<meta property="og:url" content="${head.canonical}">` : ''}
${head.image ? h`<meta property="og:image" content="${head.image}">` : ''}
${
  head.image && head.imageSize
    ? h`<meta property="og:image:width" content="${head.imageSize.width}">
<meta property="og:image:height" content="${head.imageSize.height}">`
    : ''
}
<meta property="og:locale" content="${head.locale}">
<meta name="twitter:card" content="${head.image ? 'summary_large_image' : 'summary'}">
${head.robots === 'noindex' ? h`<meta name="robots" content="noindex">` : ''}
<link rel="icon" href="${BRAND_ICON_PATH}" type="image/svg+xml">
<style>${raw(PUBLIC_PAGE_CSS)}${raw(head.analytics ? CONSENT_CSS : '')}${raw(opts.css ?? '')}</style>
${head.analytics ? analyticsTag(head.analytics, head.language) : ''}
</head>
<body>
<main>
<header class="site"><a class="brand" href="/"><img src="${BRAND_ICON_PATH}" alt="" width="32" height="32">${SITE_NAME}</a>${opts.headerLink ?? ''}</header>
${head.analytics ? consentBanner(head.language) : ''}
${main}
${head.mainUrl ? whiteLabelFooter(head.mainUrl, head.language) : ''}
</main>
</body>
</html>
`.toString();
}

function whiteLabelFooter(mainUrl: string, language: Language = 'en'): Html {
  const c = FOOTER_COPY[language];
  return h`<footer class="powered"><a href="${mainUrl}/">${c.powered}</a> · <a href="${mainUrl}${MAIN_SITE_PATH}">${c.privacy}</a> · <a href="${mainUrl}${MAIN_SITE_PATH}">${c.takedown}</a></footer>`;
}
