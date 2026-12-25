import type { CashSession } from 'npm-pkg-hook'

import { EMPTY_HISTORY_FILTERS, filterSessions } from './SessionHistory'

const row = (id: string, extra: Partial<CashSession>) => ({ id, registerId: 'c1', status: 'CLOSED', varianceMinor: '0', ...extra }) as CashSession
const rows = [row('1', { status: 'OPEN', varianceMinor: null }), row('2', { status: 'CLOSING', varianceMinor: '-500' }), row('3', { status: 'PENDING_APPROVAL', registerId: 'c2', varianceMinor: '900' }), row('4', {})]
const ids = (filters: Partial<typeof EMPTY_HISTORY_FILTERS>) => filterSessions(rows, { ...EMPTY_HISTORY_FILTERS, ...filters }).map(item => item.id)

it('filtra por etapa, caja y diferencia, y combina los criterios', () => {
  expect(ids({})).toEqual(['1', '2', '3', '4'])
  expect(ids({ status: 'ACTIVE' })).toEqual(['1', '2'])
  expect(ids({ variance: true })).toEqual(['2', '3'])
  expect(ids({ variance: true, registerId: 'c2' })).toEqual(['3'])
  expect(ids({ status: 'CLOSED', variance: true })).toEqual([])
})
