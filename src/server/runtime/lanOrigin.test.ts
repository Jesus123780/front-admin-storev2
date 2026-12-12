import type { NetworkInterfaceInfo } from 'node:os'

import { pickLanIpv4, resolveLanOrigin } from './lanOrigin'

const ipv4 = (address: string, internal = false): NetworkInterfaceInfo => ({
  address, netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal, cidr: `${address}/24`
})
const interfaces = {
  lo0: [ipv4('127.0.0.1', true)],
  utun3: [ipv4('10.8.0.2')],
  bridge100: [ipv4('192.168.64.1')],
  en5: [ipv4('192.168.50.7')],
  en0: [ipv4('192.168.1.20')]
}

describe('pickLanIpv4', () => {
  it('prefiere Wi‑Fi/Ethernet y descarta loopback, VPN y puentes virtuales', () => {
    expect(pickLanIpv4(interfaces)).toBe('192.168.1.20')
  })

  it('usa la primera interfaz real si no hay una preferida', () => {
    expect(pickLanIpv4({ lo0: [ipv4('127.0.0.1', true)], en5: [ipv4('192.168.50.7')] })).toBe('192.168.50.7')
  })

  it('ignora direcciones de enlace local y devuelve null sin red', () => {
    expect(pickLanIpv4({ en0: [ipv4('169.254.10.2')] })).toBeNull()
    expect(pickLanIpv4({ lo0: [ipv4('127.0.0.1', true)] })).toBeNull()
    expect(pickLanIpv4({})).toBeNull()
  })
})

describe('resolveLanOrigin', () => {
  it('cambia localhost por la IP de la red y conserva protocolo y puerto', () => {
    expect(resolveLanOrigin({ requestUrl: 'http://localhost:3000/api/runtime/lan-origin', env: {}, interfaces })).toBe('http://192.168.1.20:3000')
    expect(resolveLanOrigin({ requestUrl: 'http://127.0.0.1:51234/x', env: {}, interfaces })).toBe('http://192.168.1.20:51234')
    expect(resolveLanOrigin({ requestUrl: 'https://localhost/x', env: {}, interfaces })).toBe('https://192.168.1.20')
  })

  it('en la app de escritorio no adivina: lo decide el propio escritorio', () => {
    expect(resolveLanOrigin({ requestUrl: 'http://localhost:3000/x', env: { POS_RUNTIME_MANAGED: '1' }, interfaces })).toBeNull()
  })

  it('devuelve null sin red o con una URL inválida', () => {
    expect(resolveLanOrigin({ requestUrl: 'http://localhost:3000/x', env: {}, interfaces: {} })).toBeNull()
    expect(resolveLanOrigin({ requestUrl: 'no-es-url', env: {}, interfaces })).toBeNull()
  })
})
