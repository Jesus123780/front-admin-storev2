'use client'

import Image from 'next/image'
import { HoverGallery, useHoverGallery } from 'pkg-components/stories/molecules/HoverGallery'
import type { ReactNode } from 'react'

import type { InventoryUnitKind } from './inventory'
import styles from './inventoryTable.module.css'
import { FALLBACK_IMAGE, resolveImage } from './productImage'

interface ProductFrameProps {
  /** Dueño de las imágenes; sin él solo se muestra la portada. */
  unitId?: string | null
  unitType?: InventoryUnitKind
  name: string
  /** Portada tal como la guarda el servidor. */
  image?: string | null
  /** Solo la portada: en filas donde se digita, los controles de la galería serían paradas de Tab entre un campo y otro. */
  coverOnly?: boolean
  /** Texto junto a la miniatura. */
  children: ReactNode
}

/** Miniatura + texto de una unidad en cualquier tabla. Al pasar por la celda se recorren sus demás imágenes, salvo con `coverOnly`. */
export const ProductFrame = ({ unitId, unitType = 'PRODUCT', name, image, coverOnly = false, children }: ProductFrameProps) => {
  const src = resolveImage(image)
  const hasImage = src !== FALLBACK_IMAGE
  const gallery = useHoverGallery({ entityType: unitType, entityId: hasImage && !coverOnly && unitId ? unitId : null, cover: hasImage ? src : null })
  return (
    <div className={styles.product} {...gallery.hostProps}>
      <div className={styles.thumb_box}>
        <HoverGallery alt={name} controls='mini' gallery={gallery}>
          <Image
            alt=''
            className={styles.thumb}
            height={44}
            src={src}
            unoptimized={hasImage}
            width={44}
            onError={event => {
              if (!event.currentTarget.src.endsWith(FALLBACK_IMAGE)) {event.currentTarget.src = FALLBACK_IMAGE}
            }}
          />
        </HoverGallery>
      </div>
      <span className={styles.product_text}>{children}</span>
    </div>
  )
}
