'use client'

import { HoverGallery, useHoverGallery } from 'pkg-components/stories/molecules/HoverGallery'
import React, { useEffect, useState } from 'react'

import styles from './ExtraImageSlot.module.css'

interface ExtraImageSlotProps {
  name: string
  src: string | null
  /** Saved complement: in read-only slots, hovering goes through its other images. */
  extraId?: string | null
  /** Image chosen for a row not saved yet: it uploads when the form is saved. */
  pending?: boolean
  busy?: boolean
  disabled?: boolean
  /** Only shows the image (no picker, no remove). */
  readOnly?: boolean
  onPick: () => void
  onRemove: () => void
}

const CameraIcon = () => (
  <svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
    <path d='M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2' />
    <path d='M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0' />
  </svg>
)

const CloseIcon = () => (
  <svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.4' strokeLinecap='round' aria-hidden='true'>
    <path d='M18 6L6 18M6 6l12 12' />
  </svg>
)

/**
 * Square image slot of a complement row: dashed placeholder with a camera when
 * empty, the image otherwise (click to change, × to remove).
 */
export const ExtraImageSlot: React.FC<ExtraImageSlotProps> = ({
  name,
  src,
  extraId = null,
  pending = false,
  busy = false,
  disabled = false,
  readOnly = false,
  onPick,
  onRemove
}) => {
  const [broken, setBroken] = useState(false)
  useEffect(() => { setBroken(false) }, [src])

  const showImage = Boolean(src) && !broken
  // While editing, hovering offers «change image»: the gallery is only for viewing.
  const gallery = useHoverGallery({ entityType: 'EXTRA', entityId: readOnly && showImage ? extraId : null, cover: src })
  const label = name.trim() || 'complemento'
  const locked = busy || disabled || readOnly

  const title = readOnly
    ? `Imagen de ${label}`
    : showImage ? `Cambiar imagen de ${label}` : `Añadir imagen a ${label}`

  if (readOnly && showImage && src) {
    return (
      <div className={styles.root} {...gallery.hostProps}>
        <div className={styles.slot} data-readonly title={title}>
          <HoverGallery alt={title} controls='mini' gallery={gallery}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={title} className={styles.image} onError={() => { setBroken(true) }} />
          </HoverGallery>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      <button
        type='button'
        className={styles.slot}
        data-empty={!showImage || undefined}
        data-busy={busy || undefined}
        data-pending={pending || undefined}
        data-readonly={readOnly || undefined}
        aria-label={title}
        title={title}
        aria-busy={busy}
        disabled={locked}
        onClick={onPick}
      >
        {showImage && src
          ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={`Imagen de ${label}`} className={styles.image} onError={() => { setBroken(true) }} />
          )
          : <CameraIcon />}
        {showImage && (
          <span className={styles.overlay} aria-hidden='true'>
            <CameraIcon />
          </span>
        )}
        {busy && <span className={styles.spinner} aria-hidden='true' />}
      </button>

      {pending && showImage && (
        <span className={styles.pendingBadge} title='Se guarda junto con el complemento'>
          Sin guardar
        </span>
      )}

      {showImage && !busy && !readOnly && (
        <button
          type='button'
          className={styles.remove}
          aria-label={`Quitar imagen de ${label}`}
          title='Quitar imagen'
          disabled={disabled}
          onClick={onRemove}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  )
}
