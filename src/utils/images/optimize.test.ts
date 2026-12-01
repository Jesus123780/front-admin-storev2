import { encodeWithinBudget, fitWithin } from './optimize'

const blobOf = (size: number) => ({ size, type: 'image/webp' }) as Blob

describe('fitWithin', () => {
  it('scales the longest side down keeping the aspect ratio', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(1000, 3000, 1500)).toEqual({ width: 500, height: 1500 })
  })

  it('never upscales', () => {
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 })
  })
})

describe('encodeWithinBudget', () => {
  it('returns the first encode that fits', async () => {
    const encode = jest.fn(async () => blobOf(100))
    const blob = await encodeWithinBudget(encode, { maxBytes: 200 })

    expect(blob?.size).toBe(100)
    expect(encode).toHaveBeenCalledTimes(1)
  })

  it('lowers the quality before shrinking the dimensions', async () => {
    const calls: Array<[number, number]> = []
    // Size depends on quality only: fits once quality <= 0.7.
    const encode = async (scale: number, quality: number) => {
      calls.push([scale, quality])
      return blobOf(quality > 0.7 ? 1000 : 150)
    }
    const blob = await encodeWithinBudget(encode, { maxBytes: 200, quality: 0.86, minQuality: 0.6 })

    expect(blob?.size).toBe(150)
    expect(calls.every(([scale]) => scale === 1)).toBe(true)
    expect(calls.at(-1)?.[1]).toBeLessThanOrEqual(0.7)
  })

  it('shrinks the dimensions when the lowest quality is still too heavy', async () => {
    const encode = async (scale: number) => blobOf(Math.round(1000 * scale * scale))
    const blob = await encodeWithinBudget(encode, { maxBytes: 300 })

    expect(blob?.size).toBeLessThanOrEqual(300)
  })

  it('returns the smallest result when the budget cannot be met', async () => {
    const encode = async (scale: number, quality: number) => blobOf(Math.round(10000 * scale + quality))
    const blob = await encodeWithinBudget(encode, { maxBytes: 1 })

    expect(blob).not.toBeNull()
    expect(blob!.size).toBeLessThan(10000)
  })
})
