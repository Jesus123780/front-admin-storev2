import { appOrigins, windowOpenDecision } from './externalNavigation'

describe('windowOpenDecision', () => {
  const origins = appOrigins(['http://localhost:3123', 'http://192.168.1.20:3123/', null, undefined, '', 'not a url'])

  it('keeps internal routes of the app inside an app window', () => {
    expect(windowOpenDecision('http://localhost:3123/dashboard/commitments?table=1', origins)).toEqual({ action: 'allow' })
    expect(windowOpenDecision('http://192.168.1.20:3123/terms', origins)).toEqual({ action: 'allow' })
  })

  it('sends external https and http pages to the system browser', () => {
    expect(windowOpenDecision('https://checkout.wompi.co/p/?reference=abc', origins))
      .toEqual({ action: 'external', url: 'https://checkout.wompi.co/p/?reference=abc' })
    expect(windowOpenDecision('http://example.com/privacy', origins)).toEqual({ action: 'external', url: 'http://example.com/privacy' })
    // Same host, other port: a different origin, never trusted with the preload bridge.
    expect(windowOpenDecision('http://localhost:4000/', origins)).toEqual({ action: 'external', url: 'http://localhost:4000/' })
  })

  it('denies dangerous schemes and URLs with credentials', () => {
    for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,<p>x</p>', 'about:blank', 'pos-handoff://x', 'not a url']) {
      expect(windowOpenDecision(url, origins)).toEqual({ action: 'deny' })
    }
    expect(windowOpenDecision('https://user:pw@example.com/', origins)).toEqual({ action: 'deny' })
    expect(windowOpenDecision('http://user@localhost:3123/', origins)).toEqual({ action: 'deny' })
  })

  it('trusts no origin when the app has none', () => {
    expect(windowOpenDecision('http://localhost:3123/', appOrigins([]))).toEqual({ action: 'external', url: 'http://localhost:3123/' })
  })
})
