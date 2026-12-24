'use client'

import { useApolloClient } from '@apollo/client'
import { type CatalogImagesLoader as LoadImages, CatalogImagesProvider } from 'pkg-components/stories/molecules/HoverGallery'
import React, { useMemo } from 'react'

import { useAccess } from '../../context/AccessContext'
import { storeImageUrl } from '../../utils/images/storeImageUrl'
import { CATALOG_IMAGES, type CatalogImage } from './queries'
import { sortCatalogImages } from './sortImages'

/** Hovering the same card again within this time does not ask the server (another session may change the gallery). */
const FRESH_MS = 60_000

/** Gives the product, complement and category cards the rest of their images, asked for only when a card is hovered. */
export const CatalogImagesLoader: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const client = useApolloClient()
  const { can, storeId } = useAccess()
  // Same permissions the backend requires: without them cards keep just their cover.
  const canProducts = storeId !== null && can('products')
  const canCategories = storeId !== null && can('categories')

  const loader = useMemo<LoadImages | null>(() => {
    if (!canProducts && !canCategories) {return null}
    const loadedAt = new Map<string, number>()
    return async (entityType, entityId) => {
      if (!(entityType === 'CATEGORY' ? canCategories : canProducts)) {return []}
      const key = `${entityType}:${entityId}`
      const fresh = Date.now() - (loadedAt.get(key) ?? 0) < FRESH_MS
      const { data } = await client.query<{ catalogImages: CatalogImage[] }>({
        query: CATALOG_IMAGES,
        variables: { entityType, entityId },
        fetchPolicy: fresh ? 'cache-first' : 'network-only'
      })
      if (!fresh) {loadedAt.set(key, Date.now())}
      return sortCatalogImages(data?.catalogImages ?? [])
        .map(image => storeImageUrl(image.fileName))
        .filter((src): src is string => src !== undefined)
    }
    // A store change starts over: its images are others.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCategories, canProducts, client, storeId])

  return <CatalogImagesProvider loader={loader}>{children}</CatalogImagesProvider>
}
