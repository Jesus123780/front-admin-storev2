/**
 * @jest-environment node
 */
import { readRuntimeConfig, runtimeConfigScript } from './runtimeConfig'

const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv

describe('runtime config', () => {
  it('publishes only a valid http(s) backend URL', () => {
    expect(readRuntimeConfig(env({ POS_BACKEND_URL: 'http://localhost:45123/' })).backendUrl).toBe('http://localhost:45123')
    expect(readRuntimeConfig(env({ POS_BACKEND_URL: 'javascript:alert(1)' })).backendUrl).toBeNull()
    expect(readRuntimeConfig(env({}))).toEqual({ backendUrl: null, lanEnabled: null })
  })

  it('publishes the desktop LAN flag (null outside the desktop app)', () => {
    const managed = { POS_RUNTIME_MANAGED: '1' }
    expect(readRuntimeConfig(env({ ...managed, POS_LAN_ENABLED: '1' })).lanEnabled).toBe(true)
    expect(readRuntimeConfig(env({ ...managed, POS_LAN_ENABLED: '0' })).lanEnabled).toBe(false)
    expect(readRuntimeConfig(env({ ...managed, POS_LAN_ENABLED: 'yes' })).lanEnabled).toBe(false)
  })

  it('ignores POS_LAN_ENABLED outside the orchestrator (dev .env keeps the build-time backend)', () => {
    expect(readRuntimeConfig(env({ POS_LAN_ENABLED: '1' })).lanEnabled).toBeNull()
    expect(readRuntimeConfig(env({ POS_LAN_ENABLED: '0' })).lanEnabled).toBeNull()
  })

  it('cannot break out of the script element', () => {
    const script = runtimeConfigScript({ backendUrl: 'http://x/</script><script>alert(1)</script>', lanEnabled: null })
    expect(script).not.toContain('</script>')
    // Keeps the value the desktop preload defined before any page script.
    expect(script.startsWith('if(!window.__POS_RUNTIME__){window.__POS_RUNTIME__=Object.freeze(')).toBe(true)
  })
})
