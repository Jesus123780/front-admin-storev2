import { canGoBackInApp } from './canGoBackInApp'

const setNavigation = (value: unknown) => {
  Object.defineProperty(window, 'navigation', { value, configurable: true })
}
const setReferrer = (value: string) => {
  Object.defineProperty(document, 'referrer', { value, configurable: true })
}

describe('canGoBackInApp', () => {
  afterEach(() => { setNavigation(undefined); setReferrer('') })

  it('usa Navigation API cuando existe', () => {
    setNavigation({ canGoBack: false })
    setReferrer(window.location.origin + '/dashboard')
    expect(canGoBackInApp()).toBe(false)
    setNavigation({ canGoBack: true })
    expect(canGoBackInApp()).toBe(true)
  })

  it('sin Navigation API: solo referrer del mismo origen', () => {
    window.history.pushState({}, '', '/x')
    setReferrer('https://mail.example.com/inbox')
    expect(canGoBackInApp()).toBe(false)
    setReferrer('')
    expect(canGoBackInApp()).toBe(false)
    setReferrer(window.location.origin + '/dashboard')
    expect(canGoBackInApp()).toBe(true)
  })
})
