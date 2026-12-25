/** Root of every upload made before `CLOUDINARY_ROOT_FOLDER`, and its default. */
export const DEFAULT_MEDIA_ROOT = 'gobbit';

/** Slash-separated folder names; anything else could escape or break a public id. */
export const MEDIA_ROOT_PATTERN = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

/** Where an owner's files may be: older ones stay under the default root when the root changes. */
export function rootsToClean(root: string): string[] {
  return [...new Set([root, DEFAULT_MEDIA_ROOT])];
}
