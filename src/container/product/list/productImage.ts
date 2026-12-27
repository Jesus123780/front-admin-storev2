export const FALLBACK_IMAGE = '/images/placeholder-image.webp'

export const resolveImage = (image?: string | null): string => {
  if (!image) {return FALLBACK_IMAGE}
  if (image.startsWith('/images/') || image.startsWith('http')) {return image}
  return `/api/images/${encodeURIComponent(image)}`
}
