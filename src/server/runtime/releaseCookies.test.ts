/**
 * @jest-environment node
 */
import { releaseCookieHeaders, safeReturnUrl } from './releaseCookies'

describe('release of secure session cookies', () => {
  it('rewrites only the known session cookies, without Secure', () => {
    const headers = releaseCookieHeaders({ merchant: 'm1', session: 'jwt.a-b_c', other: 'x', restaurant: '' }, '192.168.10.10', ['merchant', 'restaurant', 'session'])
    expect(headers).toEqual([
      'merchant=m1; Path=/; Domain=192.168.10.10; Max-Age=604800; SameSite=Lax',
      'session=jwt.a-b_c; Path=/; Domain=192.168.10.10; Max-Age=604800; SameSite=Lax'
    ])
    expect(headers.join('')).not.toMatch(/secure/i)
  })

  it('never echoes a value that could break out of the header', () => {
    expect(releaseCookieHeaders({ merchant: 'a; Domain=evil.test' }, 'h', ['merchant'])).toEqual([])
    expect(releaseCookieHeaders({ merchant: 'a\r\nSet-Cookie: x=1' }, 'h', ['merchant'])).toEqual([])
  })

  it('only returns to the http address of the same host', () => {
    expect(safeReturnUrl('http://192.168.10.10:3000/invitation/abc?x=1', '192.168.10.10')).toBe('http://192.168.10.10:3000/invitation/abc?x=1')
    for (const back of [null, '', '/dashboard', 'https://192.168.10.10:3443/x', 'http://evil.test/x', 'http://user:pw@192.168.10.10/x', 'javascript:alert(1)']) {
      expect([back, safeReturnUrl(back, '192.168.10.10')]).toEqual([back, null])
    }
  })
})
