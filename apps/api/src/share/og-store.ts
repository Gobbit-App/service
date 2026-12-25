import { v2 as cloudinary } from 'cloudinary';
import { mediaDeliveryUrl, type MediaRendition } from '@gobbit/shared/media-constants';
import { cloudinaryDeliveryUrl, parseCloudinaryUrl } from '../lib/cloudinary-url';
import { DEFAULT_MEDIA_ROOT } from '../media/root-folder';

/** Where generated OG images live (D60); Cloudinary in production, memory in tests. */
export interface OgImageStore {
  /** This environment's own root folder (`CLOUDINARY_ROOT_FOLDER`). */
  readonly rootFolder: string;
  upload(publicId: string, png: Uint8Array): Promise<void>;
  /** Absolute URL a crawler can fetch for `publicId` with an optional transformation. */
  deliveryUrl(publicId: string, transformation?: string): string;
  /** 045 (D388, D392): absolute URL of one rendition of a stored file, any resource type. */
  mediaUrl(rendition: MediaRendition, publicId: string): string;
}

/** Cloudinary-backed store; credentials come from CLOUDINARY_URL and never leave the server. */
export function createCloudinaryOgStore(cloudinaryUrl: string, rootFolder: string): OgImageStore {
  const { cloudName, apiKey, apiSecret } = parseCloudinaryUrl(cloudinaryUrl);
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return {
    rootFolder,
    async upload(publicId, png) {
      const dataUri = `data:image/png;base64,${Buffer.from(png).toString('base64')}`;
      await cloudinary.uploader.upload(dataUri, {
        public_id: publicId,
        resource_type: 'image',
        overwrite: true,
      });
    },
    mediaUrl: (rendition, publicId) => mediaDeliveryUrl(cloudName, rendition, publicId),
    deliveryUrl: (publicId, transformation = '') =>
      cloudinaryDeliveryUrl(cloudName, publicId, transformation),
  };
}

/** In-memory store for tests: records uploads, serves deterministic URLs. */
export class MemoryOgStore implements OgImageStore {
  readonly rootFolder: string = DEFAULT_MEDIA_ROOT;
  readonly uploads = new Map<string, Uint8Array>();

  constructor(private readonly cloudName = 'test-cloud') {}

  async upload(publicId: string, png: Uint8Array): Promise<void> {
    this.uploads.set(publicId, png);
  }

  deliveryUrl(publicId: string, transformation = ''): string {
    return cloudinaryDeliveryUrl(this.cloudName, publicId, transformation);
  }

  mediaUrl(rendition: MediaRendition, publicId: string): string {
    return mediaDeliveryUrl(this.cloudName, rendition, publicId);
  }
}
