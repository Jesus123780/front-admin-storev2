import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DEVICE_ID_FILE, DeviceIdentity } from './deviceIdentity'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)

describe('DeviceIdentity', () => {
  let dir: string

  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'device-id-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('has no id before the page proposes one', () => {
    expect(new DeviceIdentity(dir).get()).toBeNull()
  })

  it('adopts the first proposal and persists it', () => {
    const identity = new DeviceIdentity(dir)
    expect(identity.adopt(A)).toBe(A)
    expect(readFileSync(join(dir, DEVICE_ID_FILE), 'utf8')).toBe(A)
    expect(new DeviceIdentity(dir).get()).toBe(A)
  })

  it('keeps the stored id when the fingerprint later changes', () => {
    new DeviceIdentity(dir).adopt(A)
    expect(new DeviceIdentity(dir).adopt(B)).toBe(A)
  })

  it('rejects malformed proposals', () => {
    const identity = new DeviceIdentity(dir)
    expect(identity.adopt('../etc')).toBeNull()
    expect(identity.adopt(42)).toBeNull()
    expect(identity.get()).toBeNull()
  })

  it('ignores a corrupted file and adopts a valid proposal over it', () => {
    writeFileSync(join(dir, DEVICE_ID_FILE), 'not-an-id')
    const identity = new DeviceIdentity(dir)
    expect(identity.get()).toBeNull()
    expect(identity.adopt(A)).toBe(A)
    expect(new DeviceIdentity(dir).get()).toBe(A)
  })
})
