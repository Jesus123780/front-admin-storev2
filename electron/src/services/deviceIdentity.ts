import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Same shape the web client produces: 256 bits in lowercase hex. */
const DEVICE_ID_PATTERN = /^[0-9a-f]{64}$/

export const DEVICE_ID_FILE = 'device-id'

/**
 * Device id of this desktop installation, persisted in userData.
 *
 * The page origin changes with OS-assigned ports, so localStorage does not survive
 * launches, and the browser fingerprint changes with screen, fonts or version. The
 * first id the page proposes is adopted and kept for this installation.
 */
export class DeviceIdentity {
  private cached: string | null | undefined

  constructor(private readonly dataDir: string) {}

  private get file(): string {
    return join(this.dataDir, DEVICE_ID_FILE)
  }

  /** Stored id, or null before the page proposes one. */
  get(): string | null {
    if (this.cached !== undefined) {return this.cached}
    try {
      const value = readFileSync(this.file, 'utf8').trim().toLowerCase()
      this.cached = DEVICE_ID_PATTERN.test(value) ? value : null
    } catch {
      this.cached = null
    }
    return this.cached
  }

  /** Keeps the first valid id ever proposed and returns the effective one. */
  adopt(candidate: unknown): string | null {
    const current = this.get()
    if (current) {return current}
    if (typeof candidate !== 'string') {return null}
    const value = candidate.trim().toLowerCase()
    if (!DEVICE_ID_PATTERN.test(value)) {return null}
    try {
      writeFileSync(this.file, value, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {throw error}
      // Another window adopted one first: that one wins. A corrupted file is replaced.
      this.cached = undefined
      const winner = this.get()
      if (winner) {return winner}
      writeFileSync(this.file, value, { mode: 0o600 })
    }
    this.cached = value
    return value
  }
}
