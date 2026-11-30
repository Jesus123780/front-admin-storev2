import { ruleForPath } from './routePermissions'

describe('ruleForPath — configuration area', () => {
  it.each([
    '/configuration',
    '/configuration/profile',
    '/configuration/notifications'
  ])('%s is open to every member', (path) => {
    expect(ruleForPath(path)).toBeNull()
  })

  it.each([
    '/configuration/general',
    '/configuration/delivery'
  ])('%s still requires settings', (path) => {
    expect(ruleForPath(path)?.views).toEqual(['settings'])
  })

  it('does not treat lookalike prefixes as the hub', () => {
    expect(ruleForPath('/configurationx')).toBeNull()
    expect(ruleForPath('/merchant')?.views).toEqual(['settings'])
  })
})
