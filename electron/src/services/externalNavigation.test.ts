import { appOrigins, windowOpenDecision } from './externalNavigation'

describe('windowOpenDecision', () => {
  const origins = appOrigins(['http://localhost:3123', 'http://192.168.1.20:3123/', null, undefined, '', 'not a url'])

  it('internal routes navigate the same window: never a second window', () => {
    expect(windowOpenDecision('http://localhost:3123/dashboard/commitments?table=1', origins))
      .toEqual({ action: 'navigate', url: 'http://localhost:3123/dashboard/commitments?table=1' })
    expect(windowOpenDecision('http://192.168.1.20:3123/terms', origins)).toEqual({ action: 'navigate', url: 'http://192.168.1.20:3123/terms' })
  })

  it('raw files served by the app open in the system viewer, not in the app window', () => {
    expect(windowOpenDecision('http://localhost:3123/api/images/photo.webp', origins))
      .toEqual({ action: 'external', url: 'http://localhost:3123/api/images/photo.webp' })
  })

  it('only the customer display of the app opens a second window', () => {
    expect(windowOpenDecision('http://localhost:3123/customer-display', origins)).toEqual({ action: 'display' })
    expect(windowOpenDecision('https://example.com/customer-display', origins).action).toBe('external')
    expect(windowOpenDecision('http://localhost:3123/customer-display/x', origins).action).toBe('navigate')
  })

  it('no other decision opens an app window', () => {
    const urls = ['http://localhost:3123/', 'http://localhost:3123/api/x', 'https://example.com/', 'about:blank', 'javascript:alert(1)']
    expect(urls.map(url => windowOpenDecision(url, origins).action)).toEqual(['navigate', 'external', 'external', 'deny', 'deny'])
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
