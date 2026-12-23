import { backendBaseUrl, cashSocketBaseUrl } from './backendUrl'

describe('backendBaseUrl', () => {
  const buildTime = process.env.NEXT_PUBLIC_URL_BACK_SERVER
  beforeEach(() => { process.env.NEXT_PUBLIC_URL_BACK_SERVER = 'http://localhost:4000' })
  afterEach(() => {
    delete window.__POS_RUNTIME__
    process.env.NEXT_PUBLIC_URL_BACK_SERVER = buildTime
  })

  it('uses the desktop runtime URL', () => {
    window.__POS_RUNTIME__ = { backendUrl: 'http://localhost:45123', lanEnabled: false }
    expect(backendBaseUrl()).toBe('http://localhost:45123')
  })

  it('never falls back to the build-time port on the desktop while the backend is unavailable', () => {
    window.__POS_RUNTIME__ = { backendUrl: null, lanEnabled: false }
    expect(backendBaseUrl()).toBe('')
  })

  it('keeps the build-time URL on web/dev (no desktop runtime)', () => {
    window.__POS_RUNTIME__ = { backendUrl: null, lanEnabled: null }
    expect(backendBaseUrl()).toBe('http://localhost:4000')
    delete window.__POS_RUNTIME__
    expect(backendBaseUrl()).toBe('http://localhost:4000')
  })
})

describe('cashSocketBaseUrl', () => {
  const buildTime = process.env.NEXT_PUBLIC_CASH_WS_URL
  beforeEach(() => { process.env.NEXT_PUBLIC_CASH_WS_URL = 'http://cash.build-time.invalid' })
  afterEach(() => {
    delete window.__POS_RUNTIME__
    process.env.NEXT_PUBLIC_CASH_WS_URL = buildTime
  })

  it('ignores the build-time cash URL on the desktop app: uses the runtime backend', () => {
    window.__POS_RUNTIME__ = { backendUrl: 'http://localhost:45123', lanEnabled: false }
    expect(cashSocketBaseUrl()).toBe('http://localhost:45123')
  })

  it('ignores it on a LAN client of the desktop app', () => {
    window.__POS_RUNTIME__ = { backendUrl: 'http://localhost:45123', lanEnabled: null, lanClient: true }
    expect(cashSocketBaseUrl()).toBe('http://localhost:45123')
  })

  it('keeps the build-time cash URL on web/dev', () => {
    expect(cashSocketBaseUrl()).toBe('http://cash.build-time.invalid')
  })
})
