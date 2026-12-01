'use client'

import {
 gql, useMutation, useQuery 
} from '@apollo/client'
import { useImageUploaderProduct } from 'npm-pkg-hook'
import { type CreateExtraLine, ImageCropModal } from 'pkg-components'
import React, {
 useCallback, useContext, useEffect, useMemo, useRef, useState 
} from 'react'

import { Context } from '../../../context/Context'
import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import { prepareThumbnailImage, THUMBNAIL_MAX_BYTES } from '../../../utils/images/thumbnail'
import { EXTRA_IMAGES, type ExtraImagesData } from './extraImages.queries'
import { ExtraImageSlot } from './ExtraImageSlot'

const SET_IMAGE_EXTRA_PRODUCT = gql`
  mutation SetImageExtraProduct($input: SetImageExtraProductInput!) {
    setImageExtraProduct(input: $input) {
      success
      message
    }
  }
`

const REMOVE_IMAGE_EXTRA_PRODUCT = gql`
  mutation RemoveImageExtraProduct($exPid: ID!) {
    removeImageExtraProduct(exPid: $exPid) {
      success
      message
    }
  }
`

interface ImageMutationResult { success: boolean, message: string }

/** What the save of the complements form resolves to (useDessertWithPrice). */
interface SaveExtrasResult {
  data?: {
    updateMultipleExtProduct?: {
      success?: boolean
      data?: Array<{ exPid?: string | null } | null> | null
    } | null
  } | null
}

/** Image chosen for a row that is not saved yet: uploaded right after saving. */
interface PendingImage { file: File, previewUrl: string }

type CropTarget = { kind: 'saved', exPid: string } | { kind: 'pending', index: number }

/** Cropper limits for complement images (square thumbnails). */
const UPLOADER_OPTIONS = { minWidth: 120, minHeight: 120, maxSizeMB: 20 }

export const savedExtraId = (line?: { exPid?: string | number | null } | null): string | null => {
  const id = line?.exPid
  return id === null || id === undefined || id === '' ? null : String(id)
}

/** Moves pending images down one slot when the row at `removed` disappears. */
/**
 * Decodes a `data:` URL into a file. The upload is built from the uploader's
 * `preview` (cropped image) because `uploader.image` still holds the original
 * file for a moment after `preview` is set.
 */
export const dataUrlToFile = (dataUrl: string, name: string): File => {
  const comma = dataUrl.indexOf(',')
  const header = dataUrl.slice(0, comma)
  const body = dataUrl.slice(comma + 1)
  const type = /^data:([^;,]+)/.exec(header)?.[1] ?? 'application/octet-stream'
  const binary = header.endsWith(';base64') ? atob(body) : decodeURIComponent(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {bytes[i] = binary.charCodeAt(i)}
  return new File([bytes], name, { type })
}

/**
 * File to upload from the uploader's `preview`: a `blob:` URL of the cropped
 * image, or a `data:` URL (original GIF).
 */
export const previewToFile = async (preview: string, name: string): Promise<File> => {
  if (preview.startsWith('data:')) {return dataUrlToFile(preview, name)}
  const blob = await (await fetch(preview)).blob()
  return new File([blob], name, { type: blob.type })
}

export const shiftPendingAfterRemoval = <T,>(pending: Map<number, T>, removed: number): Map<number, T> => {
  const next = new Map<number, T>()
  pending.forEach((value, index) => {
    if (index < removed) {next.set(index, value)}
    else if (index > removed) {next.set(index - 1, value)}
  })
  return next
}

/**
 * Pairs each unsaved row (in order) with the extra the backend created for it.
 * `created` follows the order of the unsaved rows sent to `updateMultipleExtProduct`.
 */
export const pairCreatedExtras = (
  lines: Array<{ exPid?: string | number | null } | null | undefined>,
  created: Array<{ exPid?: string | null } | null>
): Map<number, string> => {
  const unsavedIndexes = lines
    .map((line, index) => (savedExtraId(line) === null ? index : -1))
    .filter(index => index >= 0)
  const pairs = new Map<number, string>()
  unsavedIndexes.forEach((rowIndex, position) => {
    const exPid = created[position]?.exPid
    if (exPid) {pairs.set(rowIndex, String(exPid))}
  })
  return pairs
}

interface UseExtraImagesOptions {
  pId?: string | number | null
  /** Current rows of the complements form (to map new rows to created extras). */
  lines?: CreateExtraLine[]
}

/**
 * Images of a product's complements: one shared cropper; saved complements
 * upload immediately, new rows keep the image pending until the form is saved.
 * Returns the row slot for `CreateExtra`, wrappers for its save/remove/clean
 * handlers, the crop modal and an `imageOf` lookup for other views.
 */
export const useExtraImages = ({ pId, lines = [] }: UseExtraImagesOptions) => {
  const { sendNotification } = useContext(Context)
  const productId = pId === null || pId === undefined || pId === '' ? null : String(pId)

  const { data, refetch } = useQuery<ExtraImagesData>(
    EXTRA_IMAGES,
    { variables: { pId: productId }, skip: productId === null, fetchPolicy: 'no-cache' }
  )
  const [setImage] = useMutation<{ setImageExtraProduct: ImageMutationResult | null }>(SET_IMAGE_EXTRA_PRODUCT)
  const [removeImage] = useMutation<{ removeImageExtraProduct: ImageMutationResult | null }>(REMOVE_IMAGE_EXTRA_PRODUCT)

  const uploader = useImageUploaderProduct({ ...UPLOADER_OPTIONS, sendNotification })
  const targetRef = useRef<CropTarget | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pending, setPending] = useState<Map<number, PendingImage>>(new Map())

  const linesRef = useRef(lines)
  linesRef.current = lines
  const pendingRef = useRef(pending)
  pendingRef.current = pending

  const imageById = useMemo(() => {
    return new Map((data?.ExtProductFoodsAll ?? []).map(extra => [String(extra.exPid), extra.extraImage]))
  }, [data])

  const notify = useCallback((title: string, description: string, backgroundColor: 'success' | 'error' | 'warning') => {
    sendNotification({ title, description, backgroundColor })
  }, [sendNotification])

  // Object URLs of pending previews are released when they are dropped.
  const releasePending = useCallback((items: Iterable<PendingImage>) => {
    for (const item of items) {URL.revokeObjectURL(item.previewUrl)}
  }, [])
  useEffect(() => () => { releasePending(pendingRef.current.values()) }, [releasePending])

  // The hook returns new callbacks each render; keep the latest reset at hand.
  const resetUploaderRef = useRef(uploader.handleRemoveImage)
  resetUploaderRef.current = uploader.handleRemoveImage

  const pick = useCallback((target: CropTarget) => {
    if (busyId) {return}
    targetRef.current = target
    uploader.inputRef.current?.click()
  }, [busyId, uploader.inputRef])

  const uploadTo = useCallback(async (exPid: string, file: File): Promise<string | null> => {
    try {
      const image = await prepareThumbnailImage(file)
      if (image.size > THUMBNAIL_MAX_BYTES) {return 'La imagen supera los 5 MB.'}
      const { data: result } = await setImage({ variables: { input: { exPid, image } } })
      const response = result?.setImageExtraProduct
      return response?.success ? null : response?.message || 'El servidor no confirmó la imagen.'
    } catch (error) {
      return error instanceof Error ? error.message : 'Error inesperado.'
    }
  }, [setImage])

  // `preview` is set once the crop is confirmed (or right away for GIFs).
  const croppedPreview = uploader.preview
  const imageNameRef = useRef('imagen')
  imageNameRef.current = uploader.image?.name || 'imagen'
  useEffect(() => {
    const target = targetRef.current
    if (!croppedPreview || !target) {return}
    targetRef.current = null
    const name = imageNameRef.current

    void (async () => {
      const exPid = target.kind === 'saved' ? target.exPid : null
      if (exPid) {setBusyId(exPid)}
      try {
        const croppedFile = await previewToFile(croppedPreview, name)

        if (target.kind === 'pending') {
          const previewUrl = URL.createObjectURL(croppedFile)
          setPending(current => {
            const next = new Map(current)
            const previous = next.get(target.index)
            if (previous) {releasePending([previous])}
            next.set(target.index, { file: croppedFile, previewUrl })
            return next
          })
          return
        }

        const error = await uploadTo(target.exPid, croppedFile)
        if (error) {
          notify('No se pudo guardar la imagen', error, 'error')
        } else {
          await refetch()
          notify('Imagen actualizada', 'La imagen del complemento se guardó.', 'success')
        }
      } catch (cause) {
        notify('No se pudo preparar la imagen', cause instanceof Error ? cause.message : 'Error inesperado.', 'error')
      } finally {
        resetUploaderRef.current()
        if (exPid) {setBusyId(null)}
      }
    })()
  }, [croppedPreview, notify, refetch, releasePending, uploadTo])

  const removeSaved = useCallback(async (exPid: string) => {
    if (busyId) {return}
    setBusyId(exPid)
    try {
      const { data: result } = await removeImage({ variables: { exPid } })
      const response = result?.removeImageExtraProduct
      if (!response?.success) {throw new Error(response?.message || 'El servidor no confirmó el cambio.')}
      await refetch()
      notify('Imagen eliminada', 'El complemento vuelve a mostrar el icono por defecto.', 'success')
    } catch (error) {
      notify('No se pudo quitar la imagen', error instanceof Error ? error.message : 'Error inesperado.', 'error')
    } finally {
      setBusyId(null)
    }
  }, [busyId, notify, refetch, removeImage])

  const removePending = useCallback((index: number) => {
    setPending(current => {
      const item = current.get(index)
      if (!item) {return current}
      releasePending([item])
      const next = new Map(current)
      next.delete(index)
      return next
    })
  }, [releasePending])

  /** Wraps the form's save: after it creates the rows, uploads their pending images. */
  const wrapSubmit = useCallback(<A extends unknown[]>(submit?: (...args: A) => unknown) => {
    return async (...args: A) => {
      const linesAtSave = linesRef.current
      const result = await submit?.(...args) as SaveExtrasResult | undefined
      const response = result?.data?.updateMultipleExtProduct
      const queued = pendingRef.current
      if (!response?.success || queued.size === 0) {return result}

      const pairs = pairCreatedExtras(linesAtSave, response.data ?? [])
      const failures: string[] = []
      for (const [index, item] of queued) {
        const exPid = pairs.get(index)
        if (!exPid) {continue}
        const error = await uploadTo(exPid, item.file)
        if (error) {failures.push(error)}
      }
      releasePending(queued.values())
      setPending(new Map())
      await refetch()
      if (failures.length > 0) {
        notify('Complementos guardados sin algunas imágenes', `${failures[0]} Puedes volver a subirlas desde el complemento.`, 'warning')
      }
      return result
    }
  }, [notify, refetch, releasePending, uploadTo])

  /** Keeps pending images aligned with their rows when a row is removed. */
  const wrapRemove = useCallback(<A extends [number, ...unknown[]]>(remove?: (...args: A) => unknown) => {
    return (...args: A) => {
      const [index] = args
      setPending(current => {
        const item = current.get(index)
        if (item) {releasePending([item])}
        return shiftPendingAfterRemoval(current, index)
      })
      return remove?.(...args)
    }
  }, [releasePending])

  const wrapClean = useCallback((clean?: () => unknown) => {
    return () => {
      releasePending(pendingRef.current.values())
      setPending(new Map())
      return clean?.()
    }
  }, [releasePending])

  const renderImage = useCallback((line: CreateExtraLine, index: number) => {
    const exPid = savedExtraId(line)
    const queued = exPid === null ? pending.get(index) : undefined
    return (
      <ExtraImageSlot
        name={line?.extraName ?? ''}
        src={exPid ? storeImageUrl(imageById.get(exPid)) ?? null : queued?.previewUrl ?? null}
        pending={Boolean(queued)}
        busy={exPid !== null && busyId === exPid}
        disabled={busyId !== null && busyId !== exPid}
        onPick={() => { pick(exPid ? { kind: 'saved', exPid } : { kind: 'pending', index }) }}
        onRemove={() => { if (exPid) {void removeSaved(exPid)} else {removePending(index)} }}
      />
    )
  }, [busyId, imageById, pending, pick, removePending, removeSaved])

  /** Slot for a saved complement in other views (list of the product). */
  const renderSavedImage = useCallback((extra: { exPid?: string | number | null, extraName?: string | null }, readOnly = false) => {
    const exPid = savedExtraId(extra)
    if (!exPid) {return null}
    return (
      <ExtraImageSlot
        name={extra?.extraName ?? ''}
        src={storeImageUrl(imageById.get(exPid)) ?? null}
        busy={busyId === exPid}
        disabled={busyId !== null && busyId !== exPid}
        readOnly={readOnly}
        onPick={() => { pick({ kind: 'saved', exPid }) }}
        onRemove={() => { void removeSaved(exPid) }}
      />
    )
  }, [busyId, imageById, pick, removeSaved])

  const cropper = (
    <>
      <input
        ref={uploader.inputRef}
        type='file'
        accept={uploader.validTypes.join(',')}
        hidden
        aria-label='Imagen del complemento'
        onChange={event => { void uploader.onFileChange(event) }}
      />
      <ImageCropModal
        show={uploader.open}
        imageSrc={uploader.imageSrc}
        crop={uploader.crop}
        zoom={uploader.zoom}
        rotation={uploader.rotation}
        setCrop={uploader.setCrop}
        setZoom={uploader.setZoom}
        setRotation={uploader.setRotation}
        flip={uploader.flip}
        setFlip={uploader.setFlip}
        onCropComplete={uploader.onCropComplete}
        onConfirm={uploader.showCroppedImage}
        // Only closes: confirming also fires onHide before the crop is ready.
        // A cancelled crop never sets `preview`, so nothing is stored.
        onClose={uploader.handleClose}
        title='Recorta la imagen del complemento'
        aspect={1}
        zIndex={100000}
      />
    </>
  )

  const imageOf = useCallback((exPid?: string | number | null) => {
    const id = savedExtraId({ exPid })
    return id ? storeImageUrl(imageById.get(id)) ?? null : null
  }, [imageById])

  return {
    renderImage,
    renderSavedImage,
    cropper,
    imageOf,
    /** Opens the picker + cropper for a saved complement (other views). */
    editSaved: (exPid: string) => { pick({ kind: 'saved', exPid }) },
    removeSaved,
    /** Re-reads the stored images (e.g. after another editor changed them). */
    refreshImages: refetch,
    busyId,
    wrapSubmit,
    wrapRemove,
    wrapClean
  }
}
