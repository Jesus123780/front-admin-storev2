import { ruleForPath } from './routePermissions'

describe('ruleForPath — configuration area', () => {
  it.each([
    '/configuration',
    '/configuration/profile'
  ])('%s is open to every member', (path) => {
    expect(ruleForPath(path)).toBeNull()
  })

  it('device notifications require orders or WhatsApp', () => {
    expect(ruleForPath('/configuration/notifications')?.views).toEqual(['orders', 'whatsapp'])
  })

  it.each([
    '/configuration/general',
    '/configuration/delivery',
    '/configuration/printers'
  ])('%s still requires settings', (path) => {
    expect(ruleForPath(path)?.views).toEqual(['settings'])
  })

  it('does not treat lookalike prefixes as the hub', () => {
    expect(ruleForPath('/configurationx')).toBeNull()
    expect(ruleForPath('/merchant')?.views).toEqual(['settings'])
  })
})

describe('ruleForPath — own cash shift', () => {
  it('cash opens only its own screen of finance', () => {
    expect(ruleForPath('/finance/cash')?.views).toEqual(['finance', 'cash'])
    for (const path of ['/finance', '/finance/accounting', '/finance/fiscal', '/orders/reconciliation']) {
      expect(ruleForPath(path)?.views).toEqual(['finance'])
    }
  })
})
