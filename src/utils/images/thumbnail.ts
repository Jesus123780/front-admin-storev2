import { optimizeImage } from './optimize'

/** Largest side, in px, of stored thumbnails (single-image slots). */
export const THUMBNAIL_MAX_SIDE = 512

/** Upload limit enforced by the backend for images. */
export const THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024

/**
 * Shrinks an already cropped image to a thumbnail-friendly WebP before uploading
 * it (see `optimizeImage`). GIFs are kept untouched so their animation survives.
 */
export const prepareThumbnailImage = async (file: File): Promise<File> => {
  const { file: optimized } = await optimizeImage(file, { maxSide: THUMBNAIL_MAX_SIDE, maxBytes: 300 * 1024 })
  return optimized
}
