import { buildBreadcrumbs } from './buildBreadcrumbs'

describe('buildBreadcrumbs', () => {
  it('labels the first-run setup page', () => {
    const trail = buildBreadcrumbs('/setup', '', [])
    expect(trail?.items.map(item => item.label)).toContain('Configuración inicial')
  })

  it('labels the inventory units page as «Existencias» under the catalog and by segment', () => {
    const catalog = [{ mName: 'Catálogo', mPath: '/products', subModules: [] }]
    expect(buildBreadcrumbs('/products/units', '', catalog)?.items.map(item => item.label)).toEqual(['Catálogo', 'Existencias'])
    expect(buildBreadcrumbs('/inventory/units', '', [])?.items.map(item => item.label)).toContain('Existencias')
  })

  it('no muestra UUID: el detalle de empleado termina en «Empleados»', () => {
    const menu = [{ mName: 'Usuarios y roles', mPath: '/management', subModules: [] }]
    const labels = buildBreadcrumbs('/management/employees/016a0aeb-025d-4987-afb6-d6397c5cb5eb', '', menu)?.items.map(item => item.label)
    expect(labels).toEqual(['Usuarios y roles', 'Empleados'])
    expect(buildBreadcrumbs('/x/016a0aeb-025d-4987-afb6-d6397c5cb5eb', '', [])?.items.map(item => item.label)).toEqual(['X'])
  })

  it('módulos fuera del menú del rol se nombran en español', () => {
    expect(buildBreadcrumbs('/finance/accounting', '', [])?.items.map(item => item.label)).toEqual(['Caja y contabilidad', 'Contabilidad'])
    expect(buildBreadcrumbs('/purchases/invoices', '', [])?.items.map(item => item.label)).toEqual(['Compras', 'Facturas de compra'])
    expect(buildBreadcrumbs('/purchases/expenses', '', [])?.items.map(item => item.label)).toEqual(['Compras', 'Gastos'])
    expect(buildBreadcrumbs('/purchases/orders', '', [])?.items.map(item => item.label)).toEqual(['Compras', 'Órdenes de compra'])
    expect(buildBreadcrumbs('/orders', '', [])?.items.map(item => item.label)).toEqual(['Pedidos'])
    expect(buildBreadcrumbs('/clients/active', '', [])?.items.map(item => item.label)).toEqual(['Clientes', 'Activos'])
  })
})
