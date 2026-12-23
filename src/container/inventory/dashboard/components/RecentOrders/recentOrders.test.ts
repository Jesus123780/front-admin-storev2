import { COLUMNS, discountMetaOf, errorKindOf, layoutFor, rangeLabelOf, statesOf, statusTagOf } from './recentOrders'

const pct = (value: number) => value.toFixed(2).replace(/\.00$/, '')

describe('recentOrders helpers', () => {
  const TYPES = [
    { state: 0, name: 'ESPERA' },
    { state: 1, name: 'ACEPTADA' },
    { state: 2, name: 'EN PROCESO' },
    { state: 3, name: 'LISTOS' },
    { state: 4, name: 'CONCLUIDOS' },
    { state: 5, name: 'RECHAZADOS' }
  ]

  it('los estados enviados salen de la tabla de estados de la tienda', () => {
    expect(statesOf('all', TYPES)).toEqual([0, 1, 2, 3, 4, 5])
    expect(statesOf('concluded', TYPES)).toEqual([4])
    expect(statesOf('processing', TYPES)).toEqual([0, 1, 2, 3])
    expect(statesOf('rejected', TYPES)).toEqual([5])
    // Solo los estados que existen, sin duplicados.
    expect(statesOf('all', [{ state: 4, name: 'A' }, { state: 4, name: 'B' }, { state: 2, name: 'C' }])).toEqual([2, 4])
    expect(statesOf('rejected', [{ state: 4, name: 'A' }])).toEqual([])
    expect(statesOf('all', [])).toEqual([])
  })

  it('etiqueta = nombre del estado en la tabla; desconocido no se muestra como otro', () => {
    expect(statusTagOf(4, TYPES)).toEqual({ label: 'Concluidos', tone: 'success' })
    expect(statusTagOf(5, TYPES)).toEqual({ label: 'Rechazados', tone: 'failed' })
    expect(statusTagOf(-1, TYPES)).toEqual({ label: 'Desconocido', tone: 'expired' })
    expect(statusTagOf(4, [])).toEqual({ label: 'Desconocido', tone: 'expired' })
  })

  it('descuento: usa el monto del backend; porcentaje solo como etiqueta', () => {
    expect(discountMetaOf({ discountType: 'PERCENT', discountAmount: 9000, total: 90000 }, pct)).toEqual({ amount: 9000, kind: '10 %' })
    expect(discountMetaOf({ discountType: 'AMOUNT', discountAmount: 500, total: 1000 }, pct)).toEqual({ amount: 500, kind: 'Valor fijo' })
    expect(discountMetaOf({ discountType: null, discountAmount: 0, total: 1000 }, pct)).toBeNull()
    expect(discountMetaOf({ discountType: 'PERCENT', discountAmount: 100, total: 0 }, pct)).toEqual({ amount: 100, kind: 'Porcentaje' })
  })

  it('layout por ancho: pedido, estado y total siempre; sin scroll (suma de mínimos ≤ ancho útil)', () => {
    expect(layoutFor(900)).toBe('wide')
    expect(layoutFor(600)).toBe('medium')
    expect(layoutFor(360)).toBe('compact')
    const padding = { wide: 48, medium: 48, compact: 32 }
    const narrowest = { wide: 760, medium: 520, compact: 360 }
    for (const layout of ['wide', 'medium', 'compact'] as const) {
      const ids = COLUMNS[layout].map(column => column.id)
      expect(ids).toEqual(expect.arrayContaining(['order', 'status', 'total']))
      const mins = COLUMNS[layout].reduce((sum, column) => sum + column.minWidth, 0)
      expect(mins).toBeLessThanOrEqual(narrowest[layout] - padding[layout])
    }
  })

  it('rango: con total cuando el backend lo da; sin él con búsqueda', () => {
    const count = (value: number) => String(value)
    expect(rangeLabelOf(0, 6, 6, 20, count)).toBe('1–6 de 20')
    expect(rangeLabelOf(1, 6, 3, null, count)).toBe('7–9')
    expect(rangeLabelOf(0, 6, 0, 0, count)).toBe('')
  })

  it('error de red frente a error del servidor', () => {
    expect(errorKindOf(undefined)).toBeNull()
    expect(errorKindOf({ networkError: new TypeError('Failed to fetch') })).toBe('network')
    expect(errorKindOf({ networkError: { statusCode: 500 } })).toBe('server')
    expect(errorKindOf({ graphQLErrors: [{ message: 'boom' }] })).toBe('server')
  })
})
