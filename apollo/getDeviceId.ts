import { sha256 } from './sha256'

/** localStorage key of the persisted device id (browsers). */
export const DEVICE_ID_STORAGE_KEY = 'pos.device-id'
/**
 * Cookie with the same id. localStorage belongs to one origin (scheme + host + port), so the same
 * browser opened as http://host:3000 and https://host:3443 kept two ids and was listed as two
 * devices. A cookie belongs to the host, whatever the port or scheme: both origins share it.
 */
export const DEVICE_ID_COOKIE = 'pos_device_id'
/** ~400 days, the longest a browser keeps a cookie; it is renewed on each read. */
const DEVICE_ID_COOKIE_MAX_AGE = 400 * 24 * 60 * 60
const DEVICE_ID_PATTERN = /^[0-9a-f]{64}$/

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')

/** SHA-256 of the browser fingerprint: fallback only when the id cannot be persisted. */
const fingerprintId = async (): Promise<string> => {
  const { ClientJS } = await import('clientjs')
  const client = new ClientJS()
  const fingerprint = String(client.getFingerprint())
  const data = new TextEncoder().encode(fingerprint)

  // Web Crypto only exists in secure contexts (HTTPS / localhost). Over plain
  // HTTP on a LAN IP it is undefined: use the identical pure-JS SHA-256.
  const subtle = globalThis.crypto?.subtle
  if (subtle?.digest) {
    try {
      return toHex(new Uint8Array(await subtle.digest('SHA-256', data)))
    } catch {
      // Fall through to the JS implementation.
    }
  }
  return toHex(sha256(data))
}

/** 256 random bits; getRandomValues also works over plain HTTP on a LAN IP. */
const randomId = (): string | null => {
  const crypto = globalThis.crypto
  if (typeof crypto?.getRandomValues !== 'function') {return null}
  return toHex(crypto.getRandomValues(new Uint8Array(32)))
}

const valid = (value: unknown): value is string => typeof value === 'string' && DEVICE_ID_PATTERN.test(value)

const readStored = (): string | null => {
  try {
    const value = globalThis.localStorage?.getItem(DEVICE_ID_STORAGE_KEY)
    return valid(value) ? value : null
  } catch {
    return null
  }
}

/** True when the value was persisted and reads back. */
const store = (value: string): boolean => {
  try {
    globalThis.localStorage?.setItem(DEVICE_ID_STORAGE_KEY, value)
    return readStored() === value
  } catch {
    return false
  }
}

const readCookie = (): string | null => {
  try {
    const entry = globalThis.document?.cookie.split('; ').find(part => part.startsWith(`${DEVICE_ID_COOKIE}=`))
    const value = entry?.slice(DEVICE_ID_COOKIE.length + 1)
    return valid(value) ? value : null
  } catch {
    return null
  }
}

/** True when the cookie was accepted and reads back (cookies may be blocked). */
const writeCookie = (value: string): boolean => {
  try {
    if (!globalThis.document) {return false}
    globalThis.document.cookie = `${DEVICE_ID_COOKIE}=${value}; Max-Age=${DEVICE_ID_COOKIE_MAX_AGE}; Path=/; SameSite=Lax`
    return readCookie() === value
  } catch {
    return false
  }
}

/**
 * Stable id of this device for the devices list, "Este dispositivo" and login rate limits.
 *
 * The raw fingerprint changed with screen, window placement, fonts or a browser update (the
 * same computer showed up as several devices) and is identical on twin POS terminals (two
 * computers merged into one). A random id is generated once and kept:
 * - Desktop: in the main process (userData), since the page origin changes with its port.
 * - Browser: in a cookie of the host (shared by every port and scheme of that host) and in
 *   localStorage of the origin. The cookie wins, so origins that already had their own id converge
 *   on one; localStorage restores the cookie if it is cleared.
 * The fingerprint is used only when nothing can be persisted (storage blocked).
 */
export const getDeviceId = async (): Promise<string> => {
  const desktop = typeof window !== 'undefined' ? window.posDevice : undefined
  if (desktop) {
    try {
      const saved = await desktop.getId()
      if (valid(saved)) {return saved}
      const candidate = readStored() ?? randomId()
      const adopted = candidate ? await desktop.adoptId(candidate) : null
      if (valid(adopted)) {return adopted}
    } catch {
      // Older desktop build without the handlers: use the browser path.
    }
  }

  const known = readCookie() ?? readStored()
  if (known) {
    writeCookie(known)
    if (readStored() !== known) {store(known)}
    return known
  }
  const fresh = randomId()
  if (fresh) {
    const inCookie = writeCookie(fresh)
    const inStorage = store(fresh)
    if (inCookie || inStorage) {return fresh}
  }
  return await fingerprintId()
}
