import { percentBarWidth, profitTone } from './profitabilityFormat'

describe('profitTone', () => {
  it.each([
    [12.5, 'gain'],
    [-0.01, 'loss'],
    [0, 'zero'],
    [null, 'unknown'],
    [Number.NaN, 'unknown']
  ])('%p → %s', (value, tone) => {
    expect(profitTone(value as number | null)).toBe(tone)
  })
})

describe('percentBarWidth', () => {
  it.each([
    [40, 40],
    [-25, 25],
    [180, 100],
    [null, 0],
    [Number.POSITIVE_INFINITY, 0]
  ])('%p → %p', (value, width) => {
    expect(percentBarWidth(value as number | null)).toBe(width)
  })
})
