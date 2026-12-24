'use client'

import { useMutation, useQuery } from '@apollo/client'
import dynamic from 'next/dynamic'
import { ImageCropModal, ImageGallery } from 'pkg-components'
import React, {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react'

import { useFeatureAvailability } from '../../container/rewards/FeatureGate'
import { Context } from '../../context/Context'
import {
  type CropArea,
  optimizeImage,
  type OptimizeOptions,
  PRODUCT_IMAGE_OPTIONS,
  THUMB_IMAGE_OPTIONS
} from '../../utils/images/optimize'
import { storeImageUrl } from '../../utils/images/storeImageUrl'
import { InstagramIcon } from '../MediaSource/InstagramIcon'
import { MEDIA_SOURCE_CONNECTION, type MediaConnection } from '../MediaSource/queries'
import {
  ADD_CATALOG_IMAGES,
  CATALOG_IMAGES,
  type CatalogImage,
  type CatalogImageEntity,
  type CatalogImagesResponse,
  REMOVE_CATALOG_IMAGE,
  REORDER_CATALOG_IMAGES,
  SET_CATALOG_IMAGE_COVER
} from './queries'
import { uploadInBatches } from './uploadInBatches'

// Loaded the first time it is opened: the form does not pay for it.
const MediaSourceDialog = dynamic(
  async () => (await import('../MediaSource/MediaSourceDialog')).MediaSourceDialog, { ssr: false }
)

/** Same limits the backend enforces. */
export const CATALOG_IMAGE_LIMITS: Record<CatalogImageEntity, number> = { PRODUCT: 8, EXTRA: 4, CATEGORY: 4 }

const OPTIMIZE: Record<CatalogImageEntity, OptimizeOptions> = {
  PRODUCT: PRODUCT_IMAGE_OPTIONS,
  EXTRA: THUMB_IMAGE_OPTIONS,
  CATEGORY: THUMB_IMAGE_OPTIONS
}

interface CropState {
  file: File
  src: string
  crop: { x: number, y: number }
  zoom: number
  rotation: number
  area: CropArea | null
  /** Photo of an external gallery this file comes from. */
  sourceId?: string
}

/** Image chosen before the item exists (optimized, not uploaded yet). */
interface PendingImage {
  id: string
  file: File
  previewUrl: string
}

export interface CatalogGalleryProps {
  entityType: CatalogImageEntity
  /**
   * Saved item: changes apply immediately. Without it (item being created) the
   * gallery keeps the images locally until `commit(entityId)` is called.
   */
  entityId?: string | null
  /** Name of the item, used in labels. */
  itemName?: string
  title?: string
  /** Crop aspect for single uploads (width / height). */
  aspect?: number
  disabled?: boolean
  /** Called after any saved change with the new list (e.g. refresh other views). */
  onChange?: (images: CatalogImage[]) => void
  /** Current cover (pending preview or stored image), e.g. for a preview card. */
  onCoverChange?: (src: string | null) => void
  /** Densidad de la galería (`compact` en formularios densos). */
  density?: 'default' | 'compact'
  /** Oculta el título visualmente cuando la sección contenedora ya lo muestra. */
  hideTitle?: boolean
}

export interface CatalogGalleryHandle {
  /** Opens the file picker (adds images unless the limit was reached). */
  openPicker: () => void
  /** Images waiting to be uploaded (pending mode). */
  pendingCount: () => number
  /**
   * Uploads the pending images to the just-created item keeping their order and
   * cover. Returns an error message, or null when everything was saved.
   */
  commit: (entityId: string) => Promise<string | null>
}

const formatKb = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1024))} KB`

let pendingSeq = 0
const nextPendingId = (): string => `pending-${Date.now()}-${++pendingSeq}`

/**
 * Gallery editor connected to the backend (`catalog_images`). Images are
 * optimized in the browser before uploading (resize, WebP, no metadata);
 * a single image goes through the cropper, several are processed together.
 */
export const CatalogGallery = forwardRef<CatalogGalleryHandle, CatalogGalleryProps>(function CatalogGallery ({
  entityType,
  entityId = null,
  itemName = '',
  title = 'Imágenes',
  aspect = 1,
  disabled = false,
  onChange,
  onCoverChange,
  density = 'default',
  hideTitle = false
}, ref) {
  const { sendNotification } = useContext(Context)
  const limit = CATALOG_IMAGE_LIMITS[entityType]
  const saved = Boolean(entityId)
  const variables = useMemo(() => ({ entityType, entityId }), [entityType, entityId])

  const { data, loading, updateQuery } = useQuery<{ catalogImages: CatalogImage[] }>(CATALOG_IMAGES, {
    variables,
    skip: !saved,
    fetchPolicy: 'network-only'
  })
  const [addImages] = useMutation<{ addCatalogImages: CatalogImagesResponse }>(ADD_CATALOG_IMAGES)
  const [removeImage] = useMutation<{ removeCatalogImage: CatalogImagesResponse }>(REMOVE_CATALOG_IMAGE)
  const [reorderImages] = useMutation<{ reorderCatalogImages: CatalogImagesResponse }>(REORDER_CATALOG_IMAGES)
  const [setCover] = useMutation<{ setCatalogImageCover: CatalogImagesResponse }>(SET_CATALOG_IMAGE_COVER)

  const [images, setImages] = useState<CatalogImage[]>([])
  const [pending, setPending] = useState<PendingImage[]>([])
  const [pendingCoverId, setPendingCoverId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cropping, setCropping] = useState<CropState | null>(null)

  // Read from the local backend, never from Instagram. A backend without this feature, or a user
  // without permission, answers with an error and the option is simply not offered.
  const { data: mediaSource } = useQuery<{ mediaSourceConnection: MediaConnection }>(MEDIA_SOURCE_CONNECTION, {
    variables: { provider: 'INSTAGRAM' }, fetchPolicy: 'cache-first'
  })
  // Same rule as WhatsApp and invitations: it is unlocked with the first sale (the backend enforces it).
  const instagram = useFeatureAvailability('media.instagram')
  const [mediaOpen, setMediaOpen] = useState<'never' | 'open' | 'closed'>('never')
  /** Image of this gallery → external photo it came from, to point out repeated ones. */
  const [origins, setOrigins] = useState<Readonly<Record<string, string>>>({})

  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingRef = useRef(pending)
  pendingRef.current = pending
  const pendingCoverRef = useRef(pendingCoverId)
  pendingCoverRef.current = pendingCoverId
  /** Optimization in progress: `commit` waits for it so the image is not left out. */
  const optimizingRef = useRef<Promise<unknown> | null>(null)

  useEffect(() => {
    if (data?.catalogImages) {setImages(data.catalogImages)}
  }, [data])

  // Release preview URLs (cropper and pending images) when they are dropped.
  // Keyed on `src`: crop/zoom changes create a new state object but keep the same URL.
  const croppingSrc = cropping?.src ?? null
  useEffect(() => () => { if (croppingSrc) {URL.revokeObjectURL(croppingSrc)} }, [croppingSrc])
  useEffect(() => () => { pendingRef.current.forEach(item => { URL.revokeObjectURL(item.previewUrl) }) }, [])

  const count = saved ? images.length : pending.length

  const apply = useCallback((
    response: Pick<CatalogImagesResponse, 'success' | 'message' | 'errors'> & { data: CatalogImage[] | null } | undefined | null,
    fallback: string
  ): boolean => {
    if (!response) {
      setError(fallback)
      return false
    }
    if (Array.isArray(response.data)) {
      const next = response.data
      setImages(next)
      // The cards that go through these images read them from the cache: keep it as saved.
      if (saved) {updateQuery?.(() => ({ catalogImages: next }))}
      onChange?.(next)
    }
    if (!response.success) {
      setError(response.message || fallback)
      return false
    }
    setError(response.errors?.length ? response.errors.join(' ') : null)
    return true
  }, [onChange, saved, updateQuery])

  const run = useCallback(async (label: string, task: () => Promise<boolean>) => {
    setBusy(label)
    setError(null)
    try {
      return await task()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la acción.')
      return false
    } finally {
      setBusy(null)
    }
  }, [])

  /** Optimizes and then uploads (saved item) or keeps the files (pending mode). */
  const addOptimized = useCallback(async (files: File[], crop?: { area: CropArea, rotation: number }, notice?: string, sourceId?: string) => {
    const task = run(saved ? 'Optimizando y subiendo…' : 'Optimizando…', async () => {
      const optimized = await Promise.all(files.map(async file => await optimizeImage(file, OPTIMIZE[entityType], crop)))
      const before = optimized.reduce((sum, item) => sum + item.originalBytes, 0)
      const after = optimized.reduce((sum, item) => sum + item.file.size, 0)

      if (!saved) {
        const items = optimized.map(item => ({ id: nextPendingId(), file: item.file, previewUrl: URL.createObjectURL(item.file) }))
        // Ref updated right away so a `commit` waiting on this task sees the new images.
        pendingRef.current = [...pendingRef.current, ...items]
        setPending(current => [...current, ...items])
        if (sourceId) {setOrigins(current => ({ ...current, [items[0].id]: sourceId }))}
        if (notice) {setError(notice)}
        return true
      }

      const result = await uploadInBatches(
        optimized.map(item => item.file),
        async batch => (await addImages({ variables: { ...variables, images: batch } })).data?.addCatalogImages,
        'No se pudieron subir las imágenes.'
      )
      const added = result.createdImageIds.filter(Boolean).length
      const createdId = result.createdImageIds[0]
      if (sourceId && createdId) {setOrigins(current => ({ ...current, [createdId]: sourceId }))}
      const ok = apply({ ...result, message: result.message || result.errors.join(' ') }, 'No se pudieron subir las imágenes.')
      if (ok && notice) {setError(notice)}
      if (added > 0) {
        sendNotification({
          title: added === 1 ? 'Imagen agregada' : `${added} imágenes agregadas`,
          description: `Optimizadas antes de subir: ${formatKb(before)} → ${formatKb(after)}.`,
          backgroundColor: 'success'
        })
      }
      return ok
    })
    optimizingRef.current = task
    try {
      await task
    } finally {
      if (optimizingRef.current === task) {optimizingRef.current = null}
    }
  }, [addImages, apply, entityType, run, saved, sendNotification, variables])

  const handleAddFiles = (files: File[], sourceId?: string): void => {
    const remaining = limit - count
    if (remaining <= 0) {
      setError(`Máximo ${limit} imágenes.`)
      return
    }
    const accepted = files.slice(0, remaining)
    const notice = files.length > remaining
      ? `Solo se agregaron ${remaining} de ${files.length} imágenes (máximo ${limit}).`
      : undefined
    // One image (not animated): crop first. Several: process them as they are.
    if (accepted.length === 1 && accepted[0].type !== 'image/gif') {
      setCropping({ file: accepted[0], src: URL.createObjectURL(accepted[0]), crop: { x: 0, y: 0 }, zoom: 1, rotation: 0, area: null, sourceId })
      return
    }
    void addOptimized(accepted, undefined, notice)
  }

  const confirmCrop = (): void => {
    const current = cropping
    if (!current) {return}
    void addOptimized([current.file], current.area ? { area: current.area, rotation: current.rotation } : undefined, undefined, current.sourceId)
  }

  // ---------- Pending mode (item not created yet) ----------

  const pendingCover = pending.find(item => item.id === pendingCoverId) ?? pending[0] ?? null

  const removePending = (id: string): void => {
    setPending(current => {
      const item = current.find(entry => entry.id === id)
      if (item) {URL.revokeObjectURL(item.previewUrl)}
      return current.filter(entry => entry.id !== id)
    })
    if (pendingCoverId === id) {setPendingCoverId(null)}
  }

  const reorderPending = (orderedIds: string[]): void => {
    setPending(current => orderedIds
      .map(id => current.find(item => item.id === id))
      .filter((item): item is PendingImage => Boolean(item)))
  }

  useImperativeHandle(ref, () => ({
    openPicker: () => { fileInputRef.current?.click() },
    pendingCount: () => pendingRef.current.length,
    commit: async (targetId: string) => {
      // An image still being optimized must be part of this upload.
      while (optimizingRef.current) {await optimizingRef.current}
      const queued = pendingRef.current
      if (queued.length === 0) {return null}
      setBusy('Subiendo imágenes…')
      try {
        const coverIndex = Math.max(0, queued.findIndex(item => item.id === pendingCoverRef.current))
        const fallback = 'No se pudieron subir las imágenes.'
        const result = await uploadInBatches(
          queued.map(item => item.file),
          async batch => (await addImages({ variables: { entityType, entityId: targetId, images: batch } })).data?.addCatalogImages,
          fallback
        )
        if (!result.createdImageIds.some(Boolean)) {return result.message || result.errors.join(' ') || fallback}

        // Something was saved: drop the whole queue now so a retry does not upload it
        // twice. Failed files are not kept: the item now exists and its gallery switches
        // to saved mode (pending images are not shown there, and a later save could
        // attach them to another item), so the warning gives the exact count instead.
        queued.forEach(item => { URL.revokeObjectURL(item.previewUrl) })
        pendingRef.current = []
        setPending([])
        setPendingCoverId(null)

        const failed = result.createdImageIds.filter(id => !id).length
        const warnings = [
          failed > 0 ? `${failed} de ${queued.length} imágenes no se subieron; agrégalas de nuevo al editar.` : '',
          result.message,
          ...result.errors
        ].filter(Boolean)
        // The cover is the id created for the chosen file (not a gallery position).
        const coverId = result.createdImageIds[coverIndex]
        if (!coverId) {
          warnings.push('La portada elegida no se pudo subir.')
        } else if (coverIndex > 0) {
          try {
            const { data: coverResult } = await setCover({ variables: { entityType, entityId: targetId, imageId: coverId } })
            const response = coverResult?.setCatalogImageCover
            if (!response?.success) {warnings.push(response?.message || 'No se pudo asignar la portada.')}
          } catch (cause) {
            warnings.push(cause instanceof Error ? cause.message : 'No se pudo asignar la portada.')
          }
        }
        return warnings.length ? warnings.join(' ') : null
      } catch (cause) {
        return cause instanceof Error ? cause.message : 'No se pudieron subir las imágenes.'
      } finally {
        setBusy(null)
      }
    }
  }), [addImages, entityType, setCover])

  // ---------- Saved mode ----------

  const handleRemove = (imageId: string): void => {
    if (!saved) {
      removePending(imageId)
      return
    }
    void run('Quitando…', async () => {
      const { data: result } = await removeImage({ variables: { ...variables, imageId } })
      return apply(result?.removeCatalogImage, 'No se pudo quitar la imagen.')
    })
  }

  const handleSetCover = (imageId: string): void => {
    if (!saved) {
      setPendingCoverId(imageId)
      return
    }
    void run('Actualizando portada…', async () => {
      const { data: result } = await setCover({ variables: { ...variables, imageId } })
      return apply(result?.setCatalogImageCover, 'No se pudo cambiar la portada.')
    })
  }

  const handleReorder = (orderedIds: string[]): void => {
    if (!saved) {
      reorderPending(orderedIds)
      return
    }
    // Optimistic: reorder locally, roll back if the server rejects it.
    const previous = images
    const byId = new Map(images.map(image => [image.imageId, image]))
    setImages(orderedIds.map((id, position) => ({ ...(byId.get(id) as CatalogImage), position })))
    void run('Guardando orden…', async () => {
      const { data: result } = await reorderImages({ variables: { ...variables, imageIds: orderedIds } })
      const ok = apply(result?.reorderCatalogImages, 'No se pudo guardar el orden.')
      if (!ok) {setImages(previous)}
      return ok
    })
  }

  const galleryImages = useMemo(() => saved
    ? images.map(image => ({ id: image.imageId, src: storeImageUrl(image.fileName) ?? '', isCover: image.isCover }))
    : pending.map(item => ({ id: item.id, src: item.previewUrl, isCover: item.id === pendingCover?.id })), [images, pending, pendingCover, saved])

  const addedAssetIds = useMemo(() => new Set(galleryImages.flatMap(image => origins[image.id] ?? [])), [galleryImages, origins])

  const coverSrc = galleryImages.find(image => image.isCover)?.src ?? null
  const onCoverChangeRef = useRef(onCoverChange)
  onCoverChangeRef.current = onCoverChange
  useEffect(() => { onCoverChangeRef.current?.(coverSrc) }, [coverSrc])

  return (
    <>
      <ImageGallery
        fileInputRef={fileInputRef}
        density={density}
        hideTitle={hideTitle}
        images={galleryImages}
        limit={limit}
        title={title}
        itemName={itemName}
        hint={saved
          ? 'JPG, PNG, WEBP o GIF. Se optimizan antes de subir (tamaño, WebP y sin metadatos). Arrastra para ordenar.'
          : 'JPG, PNG, WEBP o GIF. Se optimizan al elegirlas y se suben al guardar. Arrastra para ordenar.'}
        busy={busy !== null || (saved && loading && images.length === 0)}
        busyLabel={busy ?? 'Cargando…'}
        error={error}
        disabled={disabled}
        sources={mediaSource?.mediaSourceConnection
          ? [{
            id: 'instagram',
            label: 'Elegir de Instagram',
            icon: <InstagramIcon />,
            lockedReason: instagram.reason ?? undefined,
            onSelect: () => { setMediaOpen('open') }
          }]
          : undefined}
        onAddFiles={files => { handleAddFiles(files) }}
        onRemove={handleRemove}
        onSetCover={handleSetCover}
        onReorder={handleReorder}
      />
      {mediaOpen !== 'never' && (
        <MediaSourceDialog
          addedAssetIds={addedAssetIds}
          onHide={() => { setMediaOpen('closed') }}
          onPick={(file, assetId) => {
            setMediaOpen('closed')
            handleAddFiles([file], assetId)
          }}
          provider='INSTAGRAM'
          show={mediaOpen === 'open'}
        />
      )}
      <ImageCropModal
        show={cropping !== null}
        imageSrc={cropping?.src ?? null}
        crop={cropping?.crop ?? { x: 0, y: 0 }}
        zoom={cropping?.zoom ?? 1}
        rotation={cropping?.rotation ?? 0}
        setCrop={crop => { setCropping(current => current && { ...current, crop }) }}
        setZoom={zoom => { setCropping(current => current && { ...current, zoom }) }}
        setRotation={rotation => { setCropping(current => current && { ...current, rotation }) }}
        onCropComplete={(_area, pixels) => { setCropping(current => current && { ...current, area: pixels }) }}
        onConfirm={confirmCrop}
        // Confirm also fires onHide: the crop was already captured above.
        onClose={() => { setCropping(null) }}
        title='Recorta la imagen'
        aspect={aspect}
        // Sin zIndex propio: el recorte se monta en <body> y usa la capa más alta de modales.
      />
    </>
  )
})
