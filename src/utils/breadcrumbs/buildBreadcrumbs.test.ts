import { buildBreadcrumbs } from './buildBreadcrumbs'

describe('buildBreadcrumbs', () => {
  it('labels the first-run setup page', () => {
    const trail = buildBreadcrumbs('/setup', '', [])
    expect(trail?.items.map(item => item.label)).toContain('Configuración inicial')
  })
})
