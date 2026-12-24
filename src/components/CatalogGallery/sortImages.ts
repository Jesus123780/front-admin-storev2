import { type CatalogImage } from './queries'

/** Cover first, then the saved order. */
export const sortCatalogImages = (images: readonly CatalogImage[]): CatalogImage[] =>
  [...images].sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.position - b.position)
