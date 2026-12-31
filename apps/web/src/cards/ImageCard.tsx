import { useState } from 'react';
import type { ReactElement } from 'react';
import type { ImagePayload } from './payload-guards';
import { useFrameLanguage } from '../i18n/reader-frame';
import { CARD_COPY } from './card-copy';
import { CloudImage } from './CloudImage';
import { Zoomable } from './Zoomable';

/** Image loading hints (D144): Browse gives the current card priority. */
export interface ImageLoading {
  /** Load now with high fetch priority instead of lazily. */
  priority?: boolean;
}

/**
 * Renders an image card with Cloudinary image or a fallback message if unavailable. `alt` is
 * decided by the caller with `imageAlt` (D206): it knows whether the title is shown next to it.
 */
export function ImageCard({
  payload,
  alt,
  cloudName,
  priority = false,
  zoomable = false,
}: {
  payload: ImagePayload;
  alt: string;
  cloudName: string | null;
  /** The reading card only: the editor's thumbnail is too small for the controls. */
  zoomable?: boolean;
} & ImageLoading): ReactElement {
  const [hasError, setHasError] = useState(false);
  const frame = useFrameLanguage();

  if (!cloudName || hasError) {
    return <p className="card-muted">{CARD_COPY[frame].imageUnavailable}</p>;
  }

  const picture = (zoom?: number) => (
    <CloudImage
      cloudName={cloudName}
      publicId={payload.publicId}
      alt={alt}
      width={payload.width}
      height={payload.height}
      priority={priority}
      zoom={zoom}
      onError={() => setHasError(true)}
    />
  );

  return (
    <figure className="image-card">{zoomable ? <Zoomable>{picture}</Zoomable> : picture()}</figure>
  );
}
