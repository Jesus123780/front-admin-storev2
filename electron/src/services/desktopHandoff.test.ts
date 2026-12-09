import { findProtocolUrl, handoffPageUrl, parseHandoffUrl } from './desktopHandoff'

const CODE = 'a'.repeat(43)

describe('desktopHandoff', () => {
  it('acepta el enlace válido y limita el destino a rutas conocidas', () => {
    expect(parseHandoffUrl(`pos-app://open?code=${CODE}&to=${encodeURIComponent('/products/products?all=true')}`))
      .toEqual({ code: CODE, to: '/products/products?all=true' })
    expect(parseHandoffUrl(`pos-app://open?code=${CODE}&to=${encodeURIComponent('https://evil.test')}`))
      .toEqual({ code: CODE, to: '/dashboard' })
    expect(parseHandoffUrl(`pos-app://open?code=${CODE}`)).toEqual({ code: CODE, to: '/dashboard' })
  })

  it('rechaza esquema, host o código inválidos', () => {
    for (const raw of [
      `https://open?code=${CODE}`, `pos-app://otro?code=${CODE}`, 'pos-app://open?code=corto',
      `pos-app://open?code=${'a'.repeat(44)}`, 'pos-app://open', 'basura', ''
    ]) {
      expect(parseHandoffUrl(raw)).toBeNull()
    }
  })

  it('encuentra la URL en argv', () => {
    expect(findProtocolUrl(['app', '--flag', `pos-app://open?code=${CODE}`])).toBe(`pos-app://open?code=${CODE}`)
    expect(findProtocolUrl(['app', 'http://x'])).toBeNull()
  })

  it('construye la página de canje en el origen actual, con el código en el fragmento', () => {
    const url = new URL(handoffPageUrl('http://127.0.0.1:3456/dashboard?x=1', { code: CODE, to: '/sales' }))
    expect(url.origin).toBe('http://127.0.0.1:3456')
    expect(url.pathname).toBe('/handoff')
    expect(url.search).toBe('')
    expect(new URLSearchParams(url.hash.slice(1)).get('code')).toBe(CODE)
  })
})
