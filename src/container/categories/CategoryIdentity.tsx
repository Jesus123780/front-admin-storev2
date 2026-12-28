import { Icon } from 'pkg-components'
import {
 HoverGallery, type HoverGalleryState, useHoverGallery 
} from 'pkg-components/stories/molecules/HoverGallery'
import { useState } from 'react'

import { categoryImageSrc } from './category-image'
import { type Category, categoryName } from './model'
import styles from './styles.module.css'

const CategoryAvatar = ({ gallery, name, src }: { gallery: HoverGalleryState, name: string, src: string | null }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = src !== null && failedSrc !== src
  return (
    <div className={styles.avatar} aria-hidden={!showImage || undefined}>
      {showImage
        ? (
          <HoverGallery alt={name} controls='mini' gallery={gallery}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt='' loading='lazy' decoding='async' className={styles.avatarImage} onError={() => { setFailedSrc(src) }} />
          </HoverGallery>
        )
        : <Icon icon='IconCategorie' size={20} color='currentColor' style={{ cursor: 'inherit' }} />}
    </div>
  )
}

/** Imagen, nombre y descripción. Con `onOpen` el nombre abre la categoría. */
export const CategoryIdentity = ({ category, onOpen }: { category: Category, onOpen?: () => void }) => {
  const cover = categoryImageSrc(category.ProImage)
  // Al pasar por la categoría se recorren sus demás imágenes; sin portada no hay nada que pedir.
  const gallery = useHoverGallery({ entityType: 'CATEGORY', entityId: cover === null ? null : category.carProId, cover })
  const name = categoryName(category)
  const description = category.ProDescription?.trim() ?? ''

  return (
    <div className={styles.identity} {...gallery.hostProps}>
      <CategoryAvatar gallery={gallery} name={name} src={cover} />
      <div className={styles.copy}>
        {onOpen
          ? <button type='button' className={styles.name} title={name} onClick={onOpen}>{name}</button>
          : <span className={styles.name} title={name}>{name}</span>}
        {description !== '' && <span className={styles.description} title={description}>{description}</span>}
      </div>
    </div>
  )
}
