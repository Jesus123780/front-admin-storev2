import { zoomRange } from './zoom'

jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('npm-pkg-hook'),
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useSalesTrend/periods')
}))

const range = (startAt: string, endAt: string) => ({ startAt, endAt, timezone: 'America/Bogota' })

describe('zoomRange', () => {
  const december = range('2026-12-01T05:00:00.000Z', '2027-01-01T05:00:00.000Z')

  it('takes the dates of the selected days or hours', () => {
    expect(zoomRange({ first: '2026-12-05', last: '2026-12-09', granularity: 'day' }, december)).toEqual({ from: '2026-12-05', to: '2026-12-09' })
    expect(zoomRange({ first: '2026-12-05T22:00', last: '2026-12-06T03:00', granularity: 'hour' }, december)).toEqual({ from: '2026-12-05', to: '2026-12-06' })
  })

  it('completes weeks and months without leaving the period', () => {
    expect(zoomRange({ first: '2026-11-30', last: '2026-12-07', granularity: 'week' }, december)).toEqual({ from: '2026-12-01', to: '2026-12-13' })
    expect(zoomRange({ first: '2028-02', last: '2028-02', granularity: 'month' }, range('2028-01-01T05:00:00.000Z', '2029-01-01T05:00:00.000Z'))).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })

  it('changes nothing for the whole period or an unreadable bucket', () => {
    expect(zoomRange({ first: '2026-12-01', last: '2026-12-31', granularity: 'day' }, december)).toBeNull()
    expect(zoomRange({ first: 'x', last: '2026-12-31', granularity: 'day' }, december)).toBeNull()
  })
})
