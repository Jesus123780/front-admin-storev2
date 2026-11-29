import { accessTokenFrom } from './qrToken'

const TOKEN = 'a'.repeat(40) + 'B_-'

describe('accessTokenFrom', () => {
  it('acepta enlaces de acceso y el token solo', () => {
    expect(accessTokenFrom(`http://192.168.40.7:3000/access/${TOKEN}`)).toBe(TOKEN)
    expect(accessTokenFrom(`/access/${TOKEN}?x=1`)).toBe(TOKEN)
    expect(accessTokenFrom(TOKEN)).toBe(TOKEN)
  })

  it('rechaza cualquier otro contenido', () => {
    expect(accessTokenFrom('https://evil.com/phish')).toBeNull()
    expect(accessTokenFrom(`https://evil.com/access/${TOKEN}x`)).toBeNull()
    expect(accessTokenFrom('')).toBeNull()
    expect(accessTokenFrom('javascript:alert(1)')).toBeNull()
  })
})
