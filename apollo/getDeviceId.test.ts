import { createHash, getRandomValues } from 'node:crypto'

import {
 DEVICE_ID_COOKIE, DEVICE_ID_STORAGE_KEY, getDeviceId 
} from './getDeviceId'

/** Mock clientjs so we can control getFingerprint output. */
const mockGetFingerprint = jest.fn()

jest.mock('clientjs', () => ({
  ClientJS: jest.fn().mockImplementation(() => ({ getFingerprint: mockGetFingerprint }))
}))

const HEX_64 = /^[0-9a-f]{64}$/
const sha256Hex = (input: string): string => createHash('sha256').update(input, 'utf8').digest('hex')

const bufferFrom = (data: ArrayBuffer | ArrayBufferView): Buffer =>
  data instanceof ArrayBuffer
    ? Buffer.from(new Uint8Array(data))
    : Buffer.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))

const subtle = {
  digest: jest.fn(async (_algorithm: AlgorithmIdentifier, data: ArrayBuffer | ArrayBufferView) => {
    const out = createHash('sha256').update(bufferFrom(data)).digest()
    return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)
  })
}

const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
const setCrypto = (value: object): void => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value })
}

afterAll(() => {
  if (originalCrypto) {Object.defineProperty(globalThis, 'crypto', originalCrypto)}
})

const clearCookie = (): void => { document.cookie = `${DEVICE_ID_COOKIE}=; Max-Age=0; Path=/` }
const cookieId = (): string | undefined => document.cookie.split('; ').find(part => part.startsWith(`${DEVICE_ID_COOKIE}=`))?.split('=')[1]

beforeEach(() => {
  jest.clearAllMocks()
  mockGetFingerprint.mockReset()
  localStorage.clear()
  clearCookie()
  setCrypto({ subtle, getRandomValues: <T extends ArrayBufferView>(array: T) => getRandomValues(array) })
})

describe('getDeviceId (browser)', () => {
  it('generates a random id once and keeps it', async () => {
    const first = await getDeviceId()
    const second = await getDeviceId()

    expect(first).toMatch(HEX_64)
    expect(second).toBe(first)
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(first)
    // The unstable fingerprint is never consulted while storage works.
    expect(mockGetFingerprint).not.toHaveBeenCalled()
  })

  it('gives twin terminals (same fingerprint) different ids', async () => {
    mockGetFingerprint.mockReturnValue('same-hardware')
    const a = await getDeviceId()
    // Another terminal: neither the storage nor the cookie of the first one.
    localStorage.clear()
    clearCookie()
    const b = await getDeviceId()
    expect(a).not.toBe(b)
  })

  it('keeps an id registered before the change', async () => {
    const legacy = sha256Hex('legacy-fingerprint')
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, legacy)
    expect(await getDeviceId()).toBe(legacy)
  })

  it('replaces a tampered stored value', async () => {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, 'not-an-id')
    const id = await getDeviceId()
    expect(id).toMatch(HEX_64)
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(id)
  })

  it('falls back to the fingerprint hash when storage and cookies are blocked', async () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    // Cookies blocked: writes are ignored and nothing reads back.
    const cookie = jest.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => undefined)
    try {
      mockGetFingerprint.mockReturnValue(456)
      expect(await getDeviceId()).toBe(sha256Hex('456'))
    } finally {
      setItem.mockRestore()
      cookie.mockRestore()
    }
  })

  it('keeps a random id in the cookie when only localStorage is blocked', async () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      const first = await getDeviceId()
      expect(first).toMatch(HEX_64)
      expect(await getDeviceId()).toBe(first)
      expect(mockGetFingerprint).not.toHaveBeenCalled()
    } finally {
      setItem.mockRestore()
    }
  })

  it('hashes the fingerprint with the JS SHA-256 when Web Crypto is missing', async () => {
    setCrypto({})
    mockGetFingerprint.mockReturnValue(123456789)
    expect(await getDeviceId()).toBe(sha256Hex('123456789'))
  })
})

describe('getDeviceId (desktop, window.posDevice)', () => {
  afterEach(() => { delete window.posDevice })

  it('uses the id kept by the main process', async () => {
    const saved = 'c'.repeat(64)
    window.posDevice = { getId: jest.fn().mockResolvedValue(saved), adoptId: jest.fn() }
    expect(await getDeviceId()).toBe(saved)
    expect(window.posDevice.adoptId).not.toHaveBeenCalled()
  })

  it('proposes a random id the first time and returns the adopted one', async () => {
    const adoptId = jest.fn(async (candidate: string) => candidate)
    window.posDevice = { getId: jest.fn().mockResolvedValue(null), adoptId }
    const id = await getDeviceId()
    expect(id).toMatch(HEX_64)
    expect(adoptId).toHaveBeenCalledWith(id)
  })

  it('migrates the id this origin already had', async () => {
    const legacy = 'd'.repeat(64)
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, legacy)
    const adoptId = jest.fn(async (candidate: string) => candidate)
    window.posDevice = { getId: jest.fn().mockResolvedValue(null), adoptId }
    expect(await getDeviceId()).toBe(legacy)
    expect(adoptId).toHaveBeenCalledWith(legacy)
  })

  it('uses the browser path when the handlers are missing (older build)', async () => {
    window.posDevice = { getId: jest.fn().mockRejectedValue(new Error('No handler')), adoptId: jest.fn() }
    const id = await getDeviceId()
    expect(id).toMatch(HEX_64)
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(id)
  })
})

describe('getDeviceId (mismo navegador, varios orígenes del mismo equipo)', () => {
  it('guarda el id también en una cookie del host', async () => {
    const id = await getDeviceId()
    expect(cookieId()).toBe(id)
  })

  it('otro puerto o esquema del mismo host (localStorage vacío) reutiliza el id de la cookie', async () => {
    const first = await getDeviceId()
    localStorage.clear()
    expect(await getDeviceId()).toBe(first)
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(first)
  })

  it('un origen que ya tenía su propio id adopta el de la cookie: quedan como un solo dispositivo', async () => {
    const shared = await getDeviceId()
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, 'b'.repeat(64))
    expect(await getDeviceId()).toBe(shared)
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(shared)
  })

  it('sin cookie (borrada) conserva el id de localStorage y la repone', async () => {
    const first = await getDeviceId()
    clearCookie()
    expect(await getDeviceId()).toBe(first)
    expect(cookieId()).toBe(first)
  })
})
