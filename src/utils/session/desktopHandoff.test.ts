import { buildDesktopLink, parseHandoffFragment } from './desktopHandoff'

const CODE = 'b'.repeat(43)

describe('desktopHandoff (cliente)', () => {
  it('arma el enlace con el destino solo si es una ruta conocida', () => {
    expect(buildDesktopLink(CODE, '/sales')).toBe(`pos-app://open?code=${CODE}&to=%2Fsales`)
    expect(buildDesktopLink(CODE, 'https://evil.test')).toBe(`pos-app://open?code=${CODE}&to=%2Fdashboard`)
  })

  it('lee el fragmento y rechaza códigos mal formados', () => {
    expect(parseHandoffFragment(`#code=${CODE}&to=%2Forders`)).toEqual({ code: CODE, to: '/orders' })
    expect(parseHandoffFragment(`code=${CODE}&to=//evil.test`)).toEqual({ code: CODE, to: '/dashboard' })
    for (const hash of ['', '#', '#code=corto', `#code=${'b'.repeat(44)}`, '#to=%2Fsales']) {
      expect(parseHandoffFragment(hash)).toBeNull()
    }
  })
})
