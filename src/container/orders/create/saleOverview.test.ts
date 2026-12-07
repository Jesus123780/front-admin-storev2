import { buildSaleOverview, type SaleOverviewCashInput } from './saleOverview'

const cash = (overrides: Partial<SaleOverviewCashInput> = {}): SaleOverviewCashInput => ({
  known: true, enabled: true, registerId: 'r1', registers: [{ id: 'r1', name: 'Caja 1' }],
  session: { status: 'OPEN', openedBy: 'u1' }, actorId: 'u1', ...overrides
})
const all = () => true

describe('buildSaleOverview', () => {
  it('caja propia abierta con el nombre de la caja y los accesos permitidos', () => {
    expect(buildSaleOverview(cash(), all)).toEqual({
      cash: { label: 'Caja abierta', tone: 'success', detail: 'Caja 1' },
      links: [
        { label: 'Gestionar caja', href: '/finance/cash' },
        { label: 'Ventas del día', href: '/sales/daily' },
        { label: 'Ventas del mes', href: '/sales/monthly' },
        { label: 'Productos', href: '/products/products' },
        { label: 'Salón', href: '/tables' }
      ]
    })
  })

  it('estados de caja: consultando, ajena, sin apertura y caja desactivada', () => {
    expect(buildSaleOverview(cash({ known: false }), all).cash).toEqual({ label: 'Consultando caja', tone: 'pending' })
    expect(buildSaleOverview(cash({ actorId: 'u2' }), all).cash).toMatchObject({ label: 'Caja no disponible', tone: 'failed' })
    expect(buildSaleOverview(cash({ session: null }), all).cash).toMatchObject({ label: 'Sin caja abierta', tone: 'pending' })
    const disabled = buildSaleOverview(cash({ enabled: false }), all)
    expect(disabled.cash).toBeNull()
    expect(disabled.links?.map(link => link.href)).not.toContain('/finance/cash')
  })

  it('solo muestra los accesos que el rol puede abrir', () => {
    const onlyTables = (views: string[]) => views.includes('tables')
    expect(buildSaleOverview(cash(), onlyTables).links).toEqual([{ label: 'Salón', href: '/tables' }])
  })
})
