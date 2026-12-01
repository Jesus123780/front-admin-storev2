import { storeImageUrl } from '@/utils/images/storeImageUrl'

/**
 * URL of a stored category image (its gallery cover), served by
 * `/api/images/[...filename]`. `null` when the category has no image.
 */
export const categoryImageSrc = (fileName?: string | null): string | null =>
  storeImageUrl(fileName) ?? null
