import type { FloorTable } from 'npm-pkg-hook'

import { isTableBusy } from './tableBusy'

const session = { sessionId: 's1' } as unknown as FloorTable['session']

describe('isTableBusy', () => {
  it('is busy when the table has an open tab', () => {
    expect(isTableBusy({ session, restricted: false })).toBe(true)
  })

  it('is busy when another employee handles the tab (restricted, session hidden)', () => {
    expect(isTableBusy({ session: null, restricted: true })).toBe(true)
  })

  it('is free without tab nor restriction', () => {
    expect(isTableBusy({ session: null, restricted: false })).toBe(false)
    expect(isTableBusy({ session: null })).toBe(false)
  })
})
