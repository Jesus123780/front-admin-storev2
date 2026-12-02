import { jest } from '@jest/globals'

import { parseGatewayRequest } from './localGateway'

jest.mock('../auth', () => ({ takeDesktopGoogleIdentity: jest.fn() }))

const host = 'pos.local:49153'
const allowlist = new Set([host])
const request = {
  headers: { host, origin: `https://${host}` },
  rawHeaders: ['Host', host, 'Origin', `https://${host}`],
  method: 'POST',
  url: '/api/graphql?test=1'
}

describe('gateway ingress validation', () => {
  it('accepts a write on the published HTTPS origin', () => {
    expect(parseGatewayRequest(request, allowlist, 'https')?.pathname).toBe('/api/graphql')
  })

  it('rejects an unadvertised Host even with a claimed same-origin request', () => {
    const attack = { ...request, headers: { host: 'other.local:49153', origin: 'https://other.local:49153' } }
    expect(parseGatewayRequest(attack, allowlist, 'https')).toBeUndefined()
  })

  it('rejects a cross-origin or originless write and upgrade', () => {
    expect(parseGatewayRequest({
      ...request, headers: { host, origin: 'https://other.local:49153' }
    }, allowlist, 'https')).toBeUndefined()
    expect(parseGatewayRequest({ ...request, headers: { host } }, allowlist, 'https')).toBeUndefined()
    expect(parseGatewayRequest({ ...request, method: 'GET', headers: { host } }, allowlist, 'https', true)).toBeUndefined()
  })

  it('rejects duplicate Host and ambiguous paths', () => {
    expect(parseGatewayRequest({ ...request, rawHeaders: [...request.rawHeaders, 'Host', host] }, allowlist, 'https')).toBeUndefined()
    for (const url of ['//other.local', 'https://other.local/', '/api/%2fgraphql', '/api/../graphql', '/api\\graphql']) {
      expect(parseGatewayRequest({ ...request, url }, allowlist, 'https')).toBeUndefined()
    }
  })
})
