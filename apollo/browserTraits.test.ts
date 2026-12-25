import { browserTraits } from './browserTraits'

const CHROME = 'Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.7680.31 Mobile Safari/537.36'

const stub = (target: object, values: Record<string, unknown>): void => {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(target, key, { configurable: true, value })
  }
}

beforeEach(() => {
  stub(navigator, { userAgent: CHROME, language: 'es-CO', hardwareConcurrency: 8, maxTouchPoints: 5 })
  stub(screen, { width: 360, height: 800, colorDepth: 24 })
})

afterAll(() => {
  for (const key of ['userAgent', 'language', 'hardwareConcurrency', 'maxTouchPoints']) {Reflect.deleteProperty(navigator, key)}
  for (const key of ['width', 'height', 'colorDepth']) {Reflect.deleteProperty(screen, key)}
})

describe('browserTraits', () => {
  it('no cambia al recargar, girar la pantalla ni actualizar el navegador o el sistema', () => {
    const before = browserTraits()
    expect(browserTraits()).toBe(before)
    stub(screen, { width: 800, height: 360 })
    expect(browserTraits()).toBe(before)
    stub(navigator, { userAgent: CHROME.replace('146.0.7680.31', '151.0.1.2').replace('Android 14', 'Android 15') })
    expect(browserTraits()).toBe(before)
  })

  it('distingue otro modelo, otro navegador y otra pantalla', () => {
    const before = browserTraits()
    stub(navigator, { userAgent: CHROME.replace('SM-G991B', 'SM-A546E') })
    expect(browserTraits()).not.toBe(before)
    stub(navigator, { userAgent: CHROME.replace('Mobile Safari', 'Mobile Safari/1 EdgA') })
    expect(browserTraits()).not.toBe(before)
    stub(navigator, { userAgent: CHROME })
    stub(screen, { width: 412 })
    expect(browserTraits()).not.toBe(before)
  })
})
