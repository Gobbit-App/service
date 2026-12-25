import type { DeckOriginOf } from '../domains/deck-origin';
import { htmlLang, ogLocale, type InvitePreview } from '@gobbit/shared';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { stagingSuffix } from '@gobbit/shared/environment';
import { frameOf } from '@gobbit/shared/i18n';
import { SHARE_COPY } from './share-copy';
import {
  MEDIA_DELIVERY,
  mediaImagesOf,
  mediaKindOf,
  type MediaRendition,
} from '@gobbit/shared/media-constants';
import { isUuid } from '../lib/resolve-deck';
import type { ShareRecord, ShareRepo } from '../repositories/share.repo';
import { ogContentHash, ogPublicId, type OgContent } from './content-hash';
import { toPlainText } from '../rich-text/plain-text';
import { excerpt, OG_DESCRIPTION_MAX, OG_IMAGE_EXCERPT_MAX } from './excerpt';
import { shareMode } from './mode';
import { ogCardTree, OG_HEIGHT, OG_VISUAL_PANEL_WIDTH, OG_WIDTH } from './og-template';
import type { OgImageStore } from './og-store';
import type { OgRenderer } from './render';
import {
  PRIVATE_SHARE_DESCRIPTION,
  PRIVATE_SHARE_TITLE,
  renderSharePage,
  type ShareMeta,
} from './share-page';
import { lineSink } from '../lib/logger';
import { eventSummary } from '../public/event-summary';
import { publicUrl } from '../public/public-url';
import { analyticsTag, withPage, type AnalyticsConfig } from '../public/analytics';
import { PUBLIC_SCREENS } from '@gobbit/shared/analytics';

/** D61: a first share waits at most this long for its image before falling back. */
export const OG_RENDER_BUDGET_MS = 3000;

/** D59: the one static private image (committed to apps/web/public by `pnpm og:static`). */
export const PRIVATE_OG_IMAGE_PATH = '/og/private.png';

/** Cloudinary transformation for an image card's own picture (D59). */
export const IMAGE_CARD_OG_TRANSFORMATION = 'c_fill,w_1200,h_630,f_jpg';

export interface ShareServiceDeps {
  repo: ShareRepo;
  /** Public origin of the PWA, e.g. https://gobbit.niranhome.win (no trailing slash). */
  origin: string;
  /** 062: a card's links name its deck's own host while the domain is active. */
  deckOrigin?: DeckOriginOf;
  /** Absent when Cloudinary isn't configured: public items then use the private image. */
  store: OgImageStore | null;
  /** Lazily created so the fonts load on the first public share, not at boot of every test. */
  renderer: () => Promise<OgRenderer>;
  log?: (message: string, err?: unknown) => void;
  renderBudgetMs?: number;
  /** D257: the tracker for the share preview; undefined = analytics off. */
  analytics?: AnalyticsConfig;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/** First public category in display order (default first, then position). */
function publicCategoryName(record: ShareRecord): string | null {
  return record.categories.find((c) => c.visibility === 'public')?.name ?? null;
}

/** 044 D413: the cover, else a link/event snapshot; media cards keep their own branches. */
function visualPublicIdOf(record: ShareRecord): string | null {
  const { item } = record;
  if (item.type === 'media') return null;
  const preview = item.payload['preview'];
  const snap =
    preview && typeof preview === 'object' ? (preview as { publicId?: unknown }).publicId : null;
  return item.cover?.publicId ?? (typeof snap === 'string' && snap !== '' ? snap : null);
}

/** Cloudinary layer: the visual fills a right-hand panel of the generated card (layer ids use ':'). */
function visualOverlay(visualPublicId: string): string {
  const layer = visualPublicId.replaceAll('/', ':');
  return `l_${layer},c_fill,g_auto,w_${OG_VISUAL_PANEL_WIDTH},h_${OG_HEIGHT}/fl_layer_apply,g_east`;
}

/** D397: a photo card's cover, the picture the share preview shows as is. */
function imagePublicIdOf(record: ShareRecord): string | null {
  const id =
    record.item.type === 'media' ? mediaImagesOf(record.item.payload)[0]?.publicId : undefined;
  return typeof id === 'string' && id !== '' ? id : null;
}

/** D397: a video's still or a PDF's first page, cropped to the preview size; else null. */
function filePreviewOf(
  record: ShareRecord,
): { rendition: MediaRendition; publicId: string } | null {
  if (record.item.type !== 'media') return null;
  const kind = mediaKindOf(record.item.payload);
  const publicId = record.item.payload['publicId'];
  if (typeof publicId !== 'string' || publicId === '') return null;
  if (kind === 'video') return { rendition: MEDIA_DELIVERY.shareVideo, publicId };
  if (kind === 'pdf') return { rendition: MEDIA_DELIVERY.sharePdf, publicId };
  return null;
}

/** The media kind the generated preview depends on (audio cards get one), else undefined. */
function mediaKindFor(record: ShareRecord): string | undefined {
  return record.item.type === 'media' ? (mediaKindOf(record.item.payload) ?? undefined) : undefined;
}

function modeOf(record: ShareRecord) {
  return shareMode({
    type: record.item.type,
    status: record.item.status,
    deletedAt: record.item.deletedAt,
    deckIsPublic: record.deck.isPublic,
    deckKind: record.deck.kind,
    surveysPublic: record.deck.surveysPublic,
    showToVisitors: record.item.payload['showToVisitors'] === true,
    categoryVisibilities: record.categories.map((c) => c.visibility),
  });
}

export function createShareService(deps: ShareServiceDeps) {
  const {
    repo,
    origin,
    store,
    renderer,
    log = lineSink('share'),
    renderBudgetMs = OG_RENDER_BUDGET_MS,
  } = deps;
  // D257: the same tag for every share preview (pattern `/s/:item`, never the id).
  const sharePageHead = withPage(deps.analytics, PUBLIC_SCREENS.share);
  const shareAnalytics = sharePageHead ? analyticsTag(sharePageHead).toString() : undefined;

  const inviteHead = withPage(deps.analytics, PUBLIC_SCREENS.invite);
  const inviteAnalytics = inviteHead ? analyticsTag(inviteHead).toString() : undefined;

  function frame(itemId: string, base = origin): Pick<ShareMeta, 'canonicalUrl' | 'redirectPath'> {
    const id = encodeURIComponent(itemId);
    return { canonicalUrl: `${base}/s/${id}`, redirectPath: `/i/${id}` };
  }

  /** D58/D59: identical for missing, deleted, invisible and private items. Nothing content-derived. */
  function privateMeta(itemId: string): ShareMeta {
    return {
      ...frame(itemId),
      title: PRIVATE_SHARE_TITLE,
      description: PRIVATE_SHARE_DESCRIPTION,
      imageUrl: `${origin}${PRIVATE_OG_IMAGE_PATH}`,
      imageWidth: OG_WIDTH,
      imageHeight: OG_HEIGHT,
      locale: 'en_US',
      lang: 'en',
    };
  }

  /** D60/D61: reuse the stored image while its hash matches; otherwise render, upload and record. */
  async function generatedImageUrl(itemId: string, content: OgContent): Promise<string | null> {
    if (!store) return null;

    const hash = ogContentHash(content);
    const existing = await repo.findOgImage(itemId);
    const deliver = (id: string) =>
      content.visualPublicId
        ? store.deliveryUrl(id, visualOverlay(content.visualPublicId))
        : store.deliveryUrl(id);
    if (existing?.contentHash === hash) return deliver(existing.publicId);

    const publicId = ogPublicId(store.rootFolder, itemId, hash);
    try {
      await withTimeout(
        (async () => {
          const render = await renderer();
          const png = await render(
            ogCardTree({
              title: content.title,
              excerpt: content.excerpt,
              categoryName: content.categoryName,
              deckName: content.deckName,
              visualPanel: !!content.visualPublicId,
            }),
          );
          await store.upload(publicId, png);
        })(),
        renderBudgetMs,
      );
    } catch (err) {
      log(`OG image for ${itemId} failed; serving the fallback image`, err);
      return content.visualPublicId
        ? store.deliveryUrl(content.visualPublicId, 'c_fill,g_auto,w_1200,h_630,f_jpg')
        : null;
    }

    await repo.saveOgImage({ itemId, contentHash: hash, publicId });
    return deliver(publicId);
  }

  /** D59/D60: the card's own picture, else the generated image, else the private one. */
  async function imageFor(record: ShareRecord): Promise<string> {
    const { item, deck } = record;
    const imagePublicId = imagePublicIdOf(record);
    if (imagePublicId && store) {
      return store.deliveryUrl(imagePublicId, IMAGE_CARD_OG_TRANSFORMATION);
    }
    const file = filePreviewOf(record);
    if (file && store) return store.mediaUrl(file.rendition, file.publicId);
    const mediaKind = mediaKindFor(record);
    const content: OgContent = {
      title: item.title,
      excerpt: eventSummary(item) ?? excerpt(item.body, OG_IMAGE_EXCERPT_MAX),
      categoryName: publicCategoryName(record),
      deckName: deck.name,
      imagePublicId,
      visualPublicId: visualPublicIdOf(record),
      ...(mediaKind ? { mediaKind } : {}),
    };
    return (await generatedImageUrl(item.id, content)) ?? `${origin}${PRIVATE_OG_IMAGE_PATH}`;
  }

  /** The record when `itemId` is in public share mode; null otherwise. */
  async function publicRecord(itemId: string): Promise<ShareRecord | null> {
    const record = isUuid(itemId) ? await repo.findRecord(itemId) : null;
    return record && modeOf(record) === 'public' ? record : null;
  }

  async function publicMeta(record: ShareRecord): Promise<ShareMeta> {
    const { item } = record;
    const imageUrl = await imageFor(record);
    const text = `${item.title} ${toPlainText(item.body)}`;
    const host = await deps.deckOrigin?.(record.deck.id);
    return {
      ...frame(item.id, host?.url),
      ...(host?.deckHost ? { siteName: record.deck.name } : {}),
      title: item.title,
      // 042: an event's preview reads "date · location"; the audience never appears.
      description: eventSummary(item) ?? (excerpt(item.body, OG_DESCRIPTION_MAX) || item.title),
      imageUrl,
      imageWidth: OG_WIDTH,
      imageHeight: OG_HEIGHT,
      locale: ogLocale(text),
      lang: htmlLang(text),
    };
  }

  return {
    /** HTML for `/s/:itemId`: OG tags for crawlers, a refresh to `/i/:itemId` for humans. */
    async sharePage(itemId: string): Promise<string> {
      const record = await publicRecord(itemId);
      return renderSharePage(
        record ? await publicMeta(record) : privateMeta(itemId),
        shareAnalytics,
      );
    },

    /** D469: HTML for `/s/invite`; deck fields only for a waiting link, nothing else ever. */
    invitePage(preview: InvitePreview, token: string | undefined): string {
      const waiting = preview.state === 'waiting';
      const lang = waiting ? (preview.language ?? 'en') : 'en';
      const copy = SHARE_COPY[lang];
      const frame = frameOf(lang);
      return renderSharePage(
        {
          title:
            (waiting ? copy.joinTitle({ deck: preview.deckName! }) : copy.goneTitle) +
            stagingSuffix(new URL(origin).hostname),
          description: waiting
            ? copy.invitedAs({
                inviter: preview.inviterName!,
                role: ROLE_COPY[lang].labels[preview.role!].label,
              })
            : copy.goneDescription,
          imageUrl: `${origin}${PRIVATE_OG_IMAGE_PATH}`,
          imageWidth: OG_WIDTH,
          imageHeight: OG_HEIGHT,
          canonicalUrl: `${origin}/s/invite`,
          redirectPath: token ? `/join?t=${encodeURIComponent(token)}` : '/join',
          locale: frame.locale,
          lang: frame.lang,
          dir: frame.dir,
          openLabel: copy.open,
        },
        inviteAnalytics,
      );
    },

    /**
     * D181: where `/s/:itemId` redirects a public card (its public page), or null to render
     * the preview page. Personal and default decks never have public pages (D174).
     */
    async publicTarget(itemId: string): Promise<string | null> {
      const record = await publicRecord(itemId);
      if (!record || record.deck.kind === 'personal' || record.deck.isDefault) return null;
      return publicUrl((await deps.deckOrigin?.(record.deck.id)) ?? origin, {
        kind: 'item',
        slug: record.deck.slug,
        itemId: record.item.id,
      });
    },

    /** D177: og:image of a card's public page, the same image `/s/` previews use. */
    async ogImageFor(itemId: string): Promise<string> {
      const record = await publicRecord(itemId);
      return record ? await imageFor(record) : `${origin}${PRIVATE_OG_IMAGE_PATH}`;
    },

    /** Absolute URL of a stored image, or null without a media store (public pages, D177). */
    imageUrl(publicId: string, transformation: string): string | null {
      return store ? store.deliveryUrl(publicId, transformation) : null;
    },

    /** 045: absolute URL of one rendition of a stored file, or null without a media store. */
    mediaUrl(rendition: MediaRendition, publicId: string): string | null {
      return store ? store.mediaUrl(rendition, publicId) : null;
    },

    /** Absolute URL of the static site image (public deck and category pages). */
    siteImageUrl: `${origin}${PRIVATE_OG_IMAGE_PATH}`,
    origin,
  };
}

export type ShareService = ReturnType<typeof createShareService>;
