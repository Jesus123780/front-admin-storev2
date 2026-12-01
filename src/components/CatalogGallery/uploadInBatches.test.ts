import { type CatalogImagesResponse } from './queries'
import { MAX_FILES_PER_REQUEST, uploadInBatches } from './uploadInBatches'

const files = (count: number): File[] => Array.from({ length: count }, (_v, i) => new File(['x'], `f${i}.webp`))
const ok = (batch: File[], prefix: string): CatalogImagesResponse => ({
  success: true,
  message: 'ok',
  errors: [],
  data: batch.map((file, position) => ({ imageId: `${prefix}${position}`, fileName: file.name, position, isCover: position === 0 })),
  createdImageIds: batch.map((_file, i) => `${prefix}${i}`)
})

describe('uploadInBatches', () => {
  it('splits the files in sequential requests of at most 5 and keeps ids in order', async () => {
    const sizes: number[] = []
    let call = 0
    const result = await uploadInBatches(files(8), async batch => {
      sizes.push(batch.length)
      return ok(batch, `b${call++}-`)
    }, 'fallback')

    expect(MAX_FILES_PER_REQUEST).toBe(5)
    expect(sizes).toEqual([5, 3])
    expect(result.success).toBe(true)
    expect(result.createdImageIds).toEqual(['b0-0', 'b0-1', 'b0-2', 'b0-3', 'b0-4', 'b1-0', 'b1-1', 'b1-2'])
  })

  it('reports a failed batch without losing the others', async () => {
    let call = 0
    const result = await uploadInBatches(files(7), async batch => {
      call++
      if (call === 1) {throw new Error('Demasiados archivos')}
      return ok(batch, 'n')
    }, 'fallback')

    expect(call).toBe(2)
    expect(result.success).toBe(false)
    expect(result.message).toBe('Demasiados archivos')
    expect(result.createdImageIds).toEqual([null, null, null, null, null, 'n0', 'n1'])
    expect(result.data).toHaveLength(2)
  })

  it('keeps null ids for files the server rejected inside a batch', async () => {
    const result = await uploadInBatches(files(3), async batch => ({
      ...ok(batch, 'i'), errors: ['f1 inválido'], createdImageIds: ['i0', null, 'i2']
    }), 'fallback')

    expect(result.success).toBe(false)
    expect(result.errors).toEqual(['f1 inválido'])
    expect(result.createdImageIds).toEqual(['i0', null, 'i2'])
  })

  it('uses the fallback when a batch gets no answer', async () => {
    const result = await uploadInBatches(files(1), async () => null, 'No se pudieron subir las imágenes.')

    expect(result).toMatchObject({ success: false, message: 'No se pudieron subir las imágenes.', data: null, createdImageIds: [null] })
  })
})
