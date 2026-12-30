import { useState } from 'react';
import type { ReactElement } from 'react';
import type { LinkHealth } from '@gobbit/shared';
import { lockedHostOf } from '@gobbit/shared/links';
import { CloudImage } from './CloudImage';
import { LinkHealthBadge } from './LinkHealthBadge';
import type { LinkPayload } from './payload-guards';
import { useFrameLanguage } from '../i18n/reader-frame';
import { CARD_COPY } from './card-copy';
import { ButtonLink } from '../ui/buttons/ButtonLink';

/** Which preview image is shown: the stored copy, the page's own image, or none (D163). */
type ImageSource = 'stored' | 'remote' | 'none';

function initialSource(payload: LinkPayload, cloudName: string | null): ImageSource {
  if (payload.preview?.publicId && cloudName) return 'stored';
  return payload.preview?.image ? 'remote' : 'none';
}

/** Displays a link card with optional preview information and its link check flag (D165). */
export function LinkCard({
  payload,
  cloudName = null,
  health = null,
  showImage = true,
}: {
  payload: LinkPayload;
  cloudName?: string | null;
  health?: LinkHealth | null;
  /** D411: an event with a cover drops the link's preview image. */
  showImage?: boolean;
}): ReactElement {
  const frame = useFrameLanguage();
  // A new photo or page image (e.g. in the editor preview) starts over from the stored copy.
  const imageKey = `${payload.preview?.publicId ?? ''}|${payload.preview?.image ?? ''}`;
  const [failed, setFailed] = useState<{ key: string; source: ImageSource } | null>(null);
  const source = failed?.key === imageKey ? failed.source : initialSource(payload, cloudName);
  const setSource = (next: ImageSource) => setFailed({ key: imageKey, source: next });

  const parsed = URL.canParse(payload.url) ? new URL(payload.url) : null;
  const isWebUrl = parsed?.protocol === 'https:' || parsed?.protocol === 'http:';
  const domain = isWebUrl ? parsed.hostname.replace(/^www\./, '') : null;
  // D168: social hosts are named by their label ("Instagram") instead of the domain line.
  const hostLabel = isWebUrl ? (lockedHostOf(payload.url)?.label ?? null) : null;

  const preview = payload.preview;
  const image = showImage ? renderImage() : null;

  function renderImage(): ReactElement | null {
    if (source === 'stored' && cloudName && preview?.publicId) {
      return (
        <CloudImage
          className="link-card__image link-card__image--stored"
          cloudName={cloudName}
          publicId={preview.publicId}
          alt=""
          width={preview.width}
          height={preview.height}
          onError={() => setSource(preview.image ? 'remote' : 'none')}
        />
      );
    }
    if (source === 'remote' && preview?.image) {
      return (
        <img
          className="link-card__image"
          src={preview.image}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setSource('none')}
        />
      );
    }
    return null;
  }

  return (
    <div className="link-card">
      {image &&
        (isWebUrl ? (
          // The picture is a second tap target for the Open button (hidden from AT and Tab).
          <a
            className="link-card__image-link"
            href={payload.url}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={-1}
            aria-hidden="true"
          >
            {image}
          </a>
        ) : (
          image
        ))}
      {health && <LinkHealthBadge health={health} />}
      {preview?.title && (
        <p className="link-card__title" dir="auto">
          {preview.title}
        </p>
      )}
      {preview?.description && (
        <p className="link-card__description" dir="auto">
          {preview.description}
        </p>
      )}
      {hostLabel ? (
        <p className="link-card__host">{hostLabel}</p>
      ) : (
        domain && <p className="link-card__domain">{domain}</p>
      )}
      {!preview?.title && (
        <p className="link-card__url">
          <bdi dir="ltr">{payload.url}</bdi>
        </p>
      )}
      {isWebUrl && (
        <ButtonLink
          className="link-card__open"
          href={payload.url}
          icon="external"
          label={CARD_COPY[frame].openLink}
          external
        />
      )}
    </div>
  );
}
