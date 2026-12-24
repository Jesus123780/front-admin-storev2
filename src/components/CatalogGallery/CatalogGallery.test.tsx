import { useMutation, useQuery } from '@apollo/client'
import { act, render } from '@testing-library/react'
import React, { createRef } from 'react'

import { Context } from '../../context/Context'
import { optimizeImage } from '../../utils/images/optimize'
import { CatalogGallery, type CatalogGalleryHandle } from './index'
import {
 ADD_CATALOG_IMAGES, type CatalogImagesResponse, SET_CATALOG_IMAGE_COVER 
} from './queries'

jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useQuery: jest.fn(), useMutation: jest.fn() }))
jest.mock('../../utils/images/optimize', () => ({ optimizeImage: jest.fn(), PRODUCT_IMAGE_OPTIONS: {}, THUMB_IMAGE_OPTIONS: {} }))

const mockAvailability = jest.fn()
jest.mock('../../container/rewards/FeatureGate', () => ({ useFeatureAvailability: (feature: string) => mockAvailability(feature) }))

interface GalleryProps { sources?: Array<{ id: string, lockedReason?: string }>, images: Array<{ id: string }>, onAddFiles: (files: File[]) => void, onSetCover: (id: string) => void }
interface CropProps { setCrop: (crop: { x: number, y: number }) => void, setZoom: (zoom: number) => void, onClose: () => void }
let gallery: GalleryProps
let cropper: CropProps
jest.mock('pkg-components', () => ({
  ImageGallery: (props: GalleryProps) => { gallery = props; return null },
  ImageCropModal: (props: CropProps) => { cropper = props; return null }
}))

const addImages = jest.fn()
const setCover = jest.fn()
const revoke = jest.fn()
let urlSeq = 0

const files = (count: number): File[] => Array.from({ length: count }, (_v, i) => new File(['x'], `f${i}.png`, { type: 'image/png' }))
const answer = (createdImageIds: Array<string | null>): { data: { addCatalogImages: CatalogImagesResponse } } => ({
  data: { addCatalogImages: { success: true, message: 'ok', errors: [], data: [], createdImageIds } }
})

const renderGallery = (): React.RefObject<CatalogGalleryHandle | null> => {
  const ref = createRef<CatalogGalleryHandle>()
  const value = { sendNotification: jest.fn() } as unknown as React.ContextType<typeof Context>
  render(<Context.Provider value={value}><CatalogGallery ref={ref} entityType='PRODUCT' /></Context.Provider>)
  return ref
}

beforeEach(() => {
  urlSeq = 0
  mockAvailability.mockReturnValue({ available: true, reason: null, grace: null })
  URL.createObjectURL = jest.fn(() => `blob:${++urlSeq}`)
  URL.revokeObjectURL = revoke
  ;(useQuery as jest.Mock).mockReturnValue({ data: undefined, loading: false })
  ;(useMutation as jest.Mock).mockImplementation((doc: unknown) => [doc === ADD_CATALOG_IMAGES ? addImages : doc === SET_CATALOG_IMAGE_COVER ? setCover : jest.fn()])
  ;(optimizeImage as jest.Mock).mockImplementation(async (file: File) => ({ file, width: 1, height: 1, originalBytes: 1 }))
})

describe('CatalogGallery (saved item)', () => {
  it('leaves the saved list in the cache the product and category cards read', async () => {
    const updateQuery = jest.fn()
    ;(useQuery as jest.Mock).mockReturnValue({ data: undefined, loading: false, updateQuery })
    const value = { sendNotification: jest.fn() } as unknown as React.ContextType<typeof Context>
    render(<Context.Provider value={value}><CatalogGallery entityType='CATEGORY' entityId='c1' /></Context.Provider>)
    const saved = [{ imageId: 'i1', fileName: 'i1.png', position: 0, isCover: true }]
    setCover.mockResolvedValue({ data: { setCatalogImageCover: { success: true, message: 'ok', errors: [], data: saved } } })
    await act(async () => { gallery.onSetCover('i1') })
    expect(updateQuery.mock.calls[0][0]()).toEqual({ catalogImages: saved })
  })
})

describe('CatalogGallery commit (pending mode)', () => {
  it('uploads in batches of 5 and sets the cover by the id created for the chosen file', async () => {
    const ref = renderGallery()
    await act(async () => { gallery.onAddFiles(files(7)) })
    act(() => { gallery.onSetCover(gallery.images[6].id) })
    // File 2 fails: the gallery positions shift, the created ids do not.
    addImages
      .mockResolvedValueOnce(answer(['a0', 'a1', null, 'a3', 'a4']))
      .mockResolvedValueOnce(answer(['b0', 'b1']))
    setCover.mockResolvedValue({ data: { setCatalogImageCover: { success: true } } })

    let error: string | null = null
    await act(async () => { error = await ref.current!.commit('p1') })

    expect(addImages.mock.calls.map(([options]) => options.variables.images.length)).toEqual([5, 2])
    expect(setCover).toHaveBeenCalledWith({ variables: { entityType: 'PRODUCT', entityId: 'p1', imageId: 'b1' } })
    expect(error).toBe('1 de 7 imágenes no se subieron; agrégalas de nuevo al editar.')
  })

  it('does not set a cover whose file failed and warns instead', async () => {
    const ref = renderGallery()
    await act(async () => { gallery.onAddFiles(files(2)) })
    act(() => { gallery.onSetCover(gallery.images[1].id) })
    addImages.mockResolvedValueOnce(answer(['a0', null]))

    let error: string | null = null
    await act(async () => { error = await ref.current!.commit('p1') })

    expect(setCover).not.toHaveBeenCalled()
    expect(error).toContain('La portada elegida no se pudo subir.')
  })

  it('clears the queue once the images are saved even if the cover fails (no duplicates on retry)', async () => {
    const ref = renderGallery()
    await act(async () => { gallery.onAddFiles(files(2)) })
    act(() => { gallery.onSetCover(gallery.images[1].id) })
    addImages.mockResolvedValueOnce(answer(['a0', 'a1']))
    setCover.mockRejectedValueOnce(new Error('network down'))

    let error: string | null = null
    await act(async () => { error = await ref.current!.commit('p1') })
    expect(error).toBe('network down')

    await act(async () => { error = await ref.current!.commit('p1') })
    expect(error).toBeNull()
    expect(addImages).toHaveBeenCalledTimes(1)
    expect(ref.current!.pendingCount()).toBe(0)
  })

  it('waits for an image still being optimized before uploading', async () => {
    const resolvers: Array<() => void> = []
    const finish = (): void => { resolvers.forEach(resolve => { resolve() }) }
    ;(optimizeImage as jest.Mock).mockImplementation(async (file: File) => await new Promise(resolve => {
      resolvers.push(() => { resolve({ file, width: 1, height: 1, originalBytes: 1 }) })
    }))
    const ref = renderGallery()
    act(() => { gallery.onAddFiles(files(2)) })
    addImages.mockResolvedValueOnce(answer(['a0', 'a1']))

    let committed: Promise<string | null> = Promise.resolve(null)
    act(() => { committed = ref.current!.commit('p1') })
    await act(async () => { finish() })
    await act(async () => { await committed })

    expect(addImages).toHaveBeenCalledTimes(1)
    expect(addImages.mock.calls[0][0].variables.images).toHaveLength(2)
  })
})

describe('CatalogGallery commit partial failures', () => {
  it('says how many images were not uploaded when a batch fails', async () => {
    const ref = renderGallery()
    await act(async () => { gallery.onAddFiles(files(7)) })
    addImages
      .mockResolvedValueOnce(answer(['a0', 'a1', 'a2', 'a3', 'a4']))
      .mockRejectedValueOnce(new Error('network down'))

    let error: string | null = null
    await act(async () => { error = await ref.current!.commit('p1') })

    expect(error).toContain('2 de 7 imágenes no se subieron')
    expect(error).toContain('network down')
    expect(ref.current!.pendingCount()).toBe(0)
  })

  it('warns when the chosen cover is the first image and it failed', async () => {
    const ref = renderGallery()
    await act(async () => { gallery.onAddFiles(files(2)) })
    addImages.mockResolvedValueOnce(answer([null, 'a1']))

    let error: string | null = null
    await act(async () => { error = await ref.current!.commit('p1') })

    expect(setCover).not.toHaveBeenCalled()
    expect(error).toContain('La portada elegida no se pudo subir.')
  })
})

describe('CatalogGallery cropper', () => {
  it('keeps the cropper image URL alive while cropping and releases it on close', () => {
    renderGallery()
    act(() => { gallery.onAddFiles(files(1)) })
    act(() => { cropper.setCrop({ x: 3, y: 4 }) })
    act(() => { cropper.setZoom(2) })
    expect(revoke).not.toHaveBeenCalled()

    act(() => { cropper.onClose() })
    expect(revoke).toHaveBeenCalledWith('blob:1')
  })
})

describe('CatalogGallery (Instagram)', () => {
  const connected = { data: { mediaSourceConnection: { status: 'DISCONNECTED' } }, loading: false }

  it('offers Instagram once the store has its first sale and explains the lock before it', () => {
    jest.mocked(useQuery).mockReturnValue(connected as never)
    renderGallery()
    expect(mockAvailability).toHaveBeenCalledWith('media.instagram')
    expect(gallery.sources).toEqual([expect.objectContaining({ id: 'instagram', lockedReason: undefined })])

    mockAvailability.mockReturnValue({ available: false, reason: 'Se desbloquea con la medalla Primera venta.', grace: null })
    renderGallery()
    expect(gallery.sources?.[0].lockedReason).toBe('Se desbloquea con la medalla Primera venta.')
  })
})
