import { granularityOptions } from './config'
import {
  bucketAxisLabel, bucketTooltipLabel, rangeDays, rangeLabel
} from './labels'

const LOCALE = 'es-CO'

describe('sales trend labels', () => {
  it('formats a bucket as a calendar value, independent of the browser timezone', () => {
    // The key is already local to the store: 23:00 stays 23:00 on the same day.
    expect(bucketAxisLabel('2026-12-05T23:00', 'hour', LOCALE)).toBe('23:00')
    expect(bucketAxisLabel('2026-12-05T00:00', 'hour', LOCALE)).toBe('00:00')
    expect(bucketAxisLabel('2026-12-05', 'day', LOCALE)).toMatch(/^0?5 (de )?dic/)
    expect(bucketAxisLabel('2026-12-28', 'week', LOCALE)).toMatch(/^28 (de )?dic/)
    expect(bucketAxisLabel('2026-01', 'month', LOCALE)).toMatch(/^ene/)
  })

  it('adds the day or the year when hours or months repeat in the axis', () => {
    expect(bucketAxisLabel('2026-12-05T09:00', 'hour', LOCALE, true)).toMatch(/dic.* 09:00$/)
    expect(bucketAxisLabel('2026-01', 'month', LOCALE, true)).toMatch(/^ene.* 2026$/)
  })

  it('states the span covered by each interval in the tooltip', () => {
    expect(bucketTooltipLabel('2026-12-05T09:00', 'hour', LOCALE)).toMatch(/0?5 (de )?dic.* · 09:00 – 10:00$/)
    expect(bucketTooltipLabel('2026-11-30', 'week', LOCALE)).toMatch(/^Semana del 30 (de )?nov.* al 0?6 (de )?dic/)
    expect(bucketTooltipLabel('2026-12', 'month', LOCALE)).toMatch(/diciembre de 2026/)
    expect(bucketTooltipLabel('2026-12-05', 'day', LOCALE)).toMatch(/sábado.*0?5 de diciembre de 2026/)
  })

  it('returns the raw key when it cannot be parsed', () => {
    expect(bucketAxisLabel('??', 'day', LOCALE)).toBe('??')
    expect(bucketTooltipLabel('', 'day', LOCALE)).toBe('')
  })

  it('labels a half-open UTC range in the store timezone', () => {
    // One Bogota day: [05:00Z, 05:00Z next day).
    expect(rangeLabel('2026-12-05T05:00:00.000Z', '2026-12-06T05:00:00.000Z', 'America/Bogota', LOCALE))
      .toMatch(/^0?5 (de )?dic.* 2026$/)
    expect(rangeLabel('2026-12-01T05:00:00.000Z', '2027-01-01T05:00:00.000Z', 'America/Bogota', LOCALE))
      .toMatch(/^0?1 (de )?dic.* 2026 – 31 (de )?dic.* 2026$/)
    expect(rangeLabel('x', 'y', 'America/Bogota', LOCALE)).toBe('')
  })

  it('counts the days of a range', () => {
    expect(rangeDays('2026-12-05T05:00:00.000Z', '2026-12-06T05:00:00.000Z')).toBe(1)
    expect(rangeDays('2026-01-01T05:00:00.000Z', '2027-01-01T05:00:00.000Z')).toBe(365)
    expect(rangeDays(undefined, undefined)).toBe(0)
  })
})

describe('granularityOptions', () => {
  const enabled = (days: number) => granularityOptions(days).filter((option) => !option.disabled).map((option) => option.value)

  it('offers only the granularities that fit the period', () => {
    expect(enabled(1)).toEqual(['auto', 'hour'])
    expect(enabled(7)).toEqual(['auto', 'hour', 'day'])
    expect(enabled(30)).toEqual(['auto', 'day', 'week'])
    expect(enabled(365)).toEqual(['auto', 'day', 'week', 'month'])
    expect(enabled(0)).toEqual(['auto', 'hour', 'day', 'week', 'month'])
  })
})
