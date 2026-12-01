'use client'

import { useQuery } from '@apollo/client'
import React, {
 useEffect, useMemo, useState 
} from 'react'

import { storeImageUrl } from '../../utils/images/storeImageUrl'
import {
 CATALOG_IMAGES, type CatalogImage, type CatalogImageEntity 
} from './queries'
import styles from './Viewer.module.css'

interface CatalogImageViewerProps {
  entityType: CatalogImageEntity
  entityId: string | null
  alt: string
  /** Shown when the item has no images. */
  fallbackSrc: string
}

/**
 * Read-only gallery: main image (cover first) + thumbnails. Arrow keys or the
 * thumbnails switch the image; with a single image it is just that image.
 */
export const CatalogImageViewer: React.FC<CatalogImageViewerProps> = ({ entityType, entityId, alt, fallbackSrc }) => {
  const { data } = useQuery<{ catalogImages: CatalogImage[] }>(CATALOG_IMAGES, {
    variables: { entityType, entityId },
    skip: !entityId,
    fetchPolicy: 'cache-and-network'
  })

  const images = useMemo(() => {
    const list = [...(data?.catalogImages ?? [])]
    // Cover first, then the saved order.
    list.sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.position - b.position)
    return list.map(image => ({ id: image.imageId, src: storeImageUrl(image.fileName) ?? fallbackSrc }))
  }, [data, fallbackSrc])

  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(0) }, [entityId, images.length])

  const current = images[index]?.src ?? fallbackSrc
  const total = images.length

  const go = (next: number): void => {
    if (total > 0) {setIndex((next + total) % total)}
  }

  return (
    <div className={styles.viewer}>
      <div
        className={styles.main}
        tabIndex={total > 1 ? 0 : -1}
        role={total > 1 ? 'group' : undefined}
        aria-roledescription={total > 1 ? 'carrusel' : undefined}
        aria-label={total > 1 ? `Imágenes de ${alt}` : undefined}
        onKeyDown={event => {
          if (event.key === 'ArrowRight') {go(index + 1)}
          if (event.key === 'ArrowLeft') {go(index - 1)}
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current} alt={total > 1 ? `${alt} (${index + 1} de ${total})` : alt} className={styles.mainImage} />
        {total > 1 && <span className={styles.position}>{index + 1}/{total}</span>}
      </div>

      {total > 1 && (
        <ul className={styles.thumbs} aria-label='Miniaturas'>
          {images.map((image, position) => (
            <li key={image.id}>
              <button
                type='button'
                className={styles.thumb}
                aria-current={position === index || undefined}
                aria-label={`Ver imagen ${position + 1} de ${total}`}
                onClick={() => { setIndex(position) }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.src} alt='' />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
