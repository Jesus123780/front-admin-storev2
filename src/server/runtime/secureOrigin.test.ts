/**
 * @jest-environment node
 */
import { resolveSecureOrigin } from './secureOrigin'

const open = async () => true
const closed = async () => false
const dev = { NODE_ENV: 'development' } as NodeJS.ProcessEnv

describe('resolveSecureOrigin', () => {
  it('offers the https gateway of the same host when it is running', async () => {
    expect(await resolveSecureOrigin({ host: '192.168.10.10:3000', env: dev, isOpen: open })).toBe('https://192.168.10.10:3443')
    expect(await resolveSecureOrigin({ host: '192.168.10.10:3000', env: { ...dev, DEV_HTTPS_PORT: '3444' }, isOpen: open })).toBe('https://192.168.10.10:3444')
  })

  it('offers nothing when the gateway is down, on localhost, in production or with an odd host', async () => {
    expect(await resolveSecureOrigin({ host: '192.168.10.10:3000', env: dev, isOpen: closed })).toBeNull()
    expect(await resolveSecureOrigin({ host: 'localhost:3000', env: dev, isOpen: open })).toBeNull()
    expect(await resolveSecureOrigin({ host: '192.168.10.10:3000', env: { NODE_ENV: 'production' } as NodeJS.ProcessEnv, isOpen: open })).toBeNull()
    expect(await resolveSecureOrigin({ host: 'evil.test/@x', env: dev, isOpen: open })).toBeNull()
    expect(await resolveSecureOrigin({ host: null, env: dev, isOpen: open })).toBeNull()
  })
})
