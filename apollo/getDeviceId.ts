import { sha256 } from './sha256'

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')

export const getDeviceId = async () => {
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
