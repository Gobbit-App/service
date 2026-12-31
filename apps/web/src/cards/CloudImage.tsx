import { useRef, useState, type ReactElement } from 'react';
import { MEDIA_DELIVERY, mediaDeliveryUrl } from '@gobbit/shared/media-constants';
import {
  cloudinaryImageUrl,
  cloudinaryPlaceholderUrl,
  cloudinarySrcSet,
  IMAGE_WIDTHS,
  renditionSrcSet,
  type RenditionAt,
} from './cloudinary';
import { imageSizesFor, useElementWidth } from './use-element-width';

export interface CloudImageProps {
  cloudName: string;
  publicId: string;
  /** `''` for decorative uses. */
  alt: string;
  /** Intrinsic px from the payload (012); omit when unknown. */
  width?: number;
  height?: number;
  /** Load now with high fetch priority (Browse current card, D144). */
  priority?: boolean;
  /** Extra class on the wrapper. */
  className?: string;
  /**
   * 045: a rendition other than the photo itself (a video still, a PDF page). Shown without the
   * blurred placeholder (one more derivation per file).
   */
  rendition?: RenditionAt;
  /** The box is scaled up on screen: ask for a sharper file. */
  zoom?: number;
  /** The caller swaps in its fallback copy. */
  onError?: () => void;
}

const ZOOM_WIDTHS = [...IMAGE_WIDTHS, 2160];

type LoadState = 'loading' | 'loaded' | 'error';

/**
 * The one renderer of stored images (D161): `sizes` from the measured wrapper, a box reserved
 * from the payload dimensions, and a blurred placeholder until the sharp image loads.
 */
export function CloudImage({
  cloudName,
  publicId,
  alt,
  width,
  height,
  priority = false,
  className,
  rendition,
  zoom = 1,
  onError,
}: CloudImageProps): ReactElement {
  const wrapper = useRef<HTMLSpanElement>(null);
  const measured = useElementWidth(wrapper);
  const [state, setState] = useState<LoadState>('loading');
  // Offline, the sharper file may not load: keep the one already on screen.
  const [zoomFailed, setZoomFailed] = useState(false);
  const sharp = zoom > 1 && !zoomFailed;
  const known = width !== undefined && height !== undefined;
  const loading = priority ? 'eager' : 'lazy';

  const classes = [
    'cloud-image',
    known ? null : 'cloud-image--unknown',
    state === 'loaded' ? 'cloud-image--loaded' : null,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span ref={wrapper} className={classes}>
      {state === 'loading' && !rendition && (
        <img
          className="cloud-image__placeholder"
          aria-hidden="true"
          alt=""
          src={cloudinaryPlaceholderUrl(cloudName, publicId)}
          loading={loading}
          decoding="async"
        />
      )}
      <img
        className="cloud-image__img"
        alt={alt}
        src={
          rendition
            ? mediaDeliveryUrl(cloudName, rendition(720), publicId)
            : cloudinaryImageUrl(cloudName, publicId, 720)
        }
        srcSet={
          sharp
            ? renditionSrcSet(cloudName, publicId, rendition ?? MEDIA_DELIVERY.image, ZOOM_WIDTHS)
            : rendition
              ? renditionSrcSet(cloudName, publicId, rendition)
              : cloudinarySrcSet(cloudName, publicId)
        }
        sizes={
          measured === null
            ? imageSizesFor(window.innerWidth)
            : `${measured * (sharp ? zoom : 1)}px`
        }
        width={known ? width : undefined}
        height={known ? height : undefined}
        loading={loading}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onLoad={() => setState('loaded')}
        onError={() => {
          if (sharp) return setZoomFailed(true);
          setState('error');
          onError?.();
        }}
      />
    </span>
  );
}
