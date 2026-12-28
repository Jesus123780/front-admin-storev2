import {
  buildOrderBoard, canMoveBetween, canReorderCardsIn, countByColumn, financialBadgeOf, flattenBoard, isColumnShown, metricsFromCounts, minorToMajor, moveTargetsFrom,
  reorderInternalColumns, serverSortOf, sortModeOf, splitBoardColumns
} from './orderBoard'
import {
 BOARD_COLUMNS, BOARD_STATUSES, REGRESSION_ORDERS 
} from './orderBoard.fixtures'

describe('modelo del tablero — casos reales de regresión', () => {
  const model = buildOrderBoard(REGRESSION_ORDERS, BOARD_COLUMNS, BOARD_STATUSES)

  it('ubica cada orden en la columna que decide el backend', () => {
    const where = Object.fromEntries([...model.groups].flatMap(([id, list]) => list.map(o => [o.pCodeRef, id])))
    expect(where).toEqual({
      'T-11203789': 'st-accepted',
      'T-30146960': 'st-ready',
      'T-82319184': 'REFUNDED',
      'T-18344145': 'st-concluded'
    })
  })

  it('cuenta CONCLUIDA 1 y DEVUELTAS 1 (la devuelta no se cuenta como concluida)', () => {
    expect(model.counts).toMatchObject({ 'st-accepted': 1, 'st-ready': 1, 'st-concluded': 1, REFUNDED: 1, 'st-rejected': 0 })
    expect(model.metrics).toEqual({ total: 4, toManage: 2, concluded: 1, refunded: 1, corrected: 0, rejected: 0, refundPending: 1 })
  })

  it('agrega dinero en unidades menores: original $28.000, devuelto $7.000, neto $21.000; el pendiente no se descuenta', () => {
    expect(model.money.originalMinor).toBe(BigInt(2800000))
    expect(model.money.confirmedRefundMinor).toBe(BigInt(700000))
    expect(model.money.netMinor).toBe(BigInt(2100000))
    expect([model.money.originalMinor, model.money.confirmedRefundMinor, model.money.netMinor].map(minorToMajor)).toEqual([28000, 7000, 21000])
  })

  it('no usa netTotal como importe vigente: la devuelta vale 0 neto aunque netTotal sea 7000', () => {
    const refunded = REGRESSION_ORDERS.find(o => o.pCodeRef === 'T-82319184')!
    expect(refunded.netTotal).toBe(7000)
    expect(minorToMajor(refunded.settlement!.netMinor)).toBe(0)
  })

  it('filtrar por columna conserva los contadores de los chips y filtra el tablero', () => {
    const filtered = buildOrderBoard(REGRESSION_ORDERS, BOARD_COLUMNS, BOARD_STATUSES, { selectedColumnIds: ['REFUNDED'] })
    expect(filtered.columns.map(c => c.id)).toEqual(['REFUNDED'])
    expect(flattenBoard(filtered).map(o => o.pCodeRef)).toEqual(['T-82319184'])
    expect(countByColumn(REGRESSION_ORDERS, BOARD_COLUMNS, BOARD_STATUSES)).toMatchObject({ 'st-concluded': 1, REFUNDED: 1 })
  })

  it('una orden en una columna desconocida queda sin clasificar en lugar de inventar su columna', () => {
    const odd = buildOrderBoard([{ ...REGRESSION_ORDERS[0], pCodeRef: 'T-X', boardColumnId: 'deleted-status' }], BOARD_COLUMNS, BOARD_STATUSES)
    expect(odd.unclassified.map(o => o.pCodeRef)).toEqual(['T-X'])
  })
})

describe('destinos permitidos', () => {
  const byId = (id: string) => BOARD_COLUMNS.find(c => c.id === id)

  it('solo se reordenan a mano las etapas en orden «Manual» que reciben tarjetas', () => {
    const accepted = byId('st-accepted')!
    expect(canReorderCardsIn(accepted)).toBe(true)
    expect(canReorderCardsIn({ ...accepted, sortMode: 'DATE' })).toBe(false)
    expect(canReorderCardsIn({ ...accepted, acceptsDrop: false })).toBe(false)
    expect(canReorderCardsIn(byId('REFUNDED'))).toBe(false)
    expect(canReorderCardsIn(undefined)).toBe(false)
    // Older servers send no sortMode: manual.
    expect(sortModeOf({ sortMode: undefined as never })).toBe('MANUAL')
  })

  it('respeta el flujo interno, permite columnas financieras y nunca la derivada', () => {
    // ESPERA → solo ACEPTADA por flujo; las financieras las decide el backend.
    expect(moveTargetsFrom('st-wait', BOARD_COLUMNS).map(c => c.id)).toEqual(['st-accepted', 'st-concluded', 'st-rejected'])
    expect(canMoveBetween(byId('st-wait'), byId('REFUNDED'))).toBe(false)
  })

  it('un estado final no sale a internos pero sí a financieros', () => {
    expect(moveTargetsFrom('st-ready', BOARD_COLUMNS).map(c => c.id)).toEqual(['st-concluded', 'st-rejected'])
  })

  it('RECHAZADA y DEVUELTAS no sueltan tarjetas', () => {
    expect(moveTargetsFrom('st-rejected', BOARD_COLUMNS)).toEqual([])
    expect(moveTargetsFrom('REFUNDED', BOARD_COLUMNS)).toEqual([])
  })
})

describe('reordenar columnas', () => {
  it('solo mueve columnas internas y devuelve el nuevo orden interno', () => {
    expect(reorderInternalColumns(BOARD_COLUMNS, 'st-ready', 0)).toEqual(['st-ready', 'st-wait', 'st-accepted', 'st-process'])
    expect(reorderInternalColumns(BOARD_COLUMNS, 'st-concluded', 0)).toBeNull()
    expect(reorderInternalColumns(BOARD_COLUMNS, 'st-wait', 0)).toBeNull()
  })
})

describe('lectura financiera de una orden', () => {
  const { financeOf } = jest.requireActual('./orderBoard') as typeof import('./orderBoard')
  const get = (code: string) => financeOf(REGRESSION_ORDERS.find(o => o.pCodeRef === code)!)

  it('devuelta totalmente: 0 neto con original y devuelto', () => {
    expect(get('T-82319184')).toMatchObject({ amount: 0, originalAmount: 7000, refundedAmount: 7000, label: 'Devuelta totalmente', tone: 'danger' })
  })
  it('reembolso pendiente: no descuenta el importe', () => {
    expect(get('T-18344145')).toMatchObject({ amount: 7000, refundedAmount: null, label: 'Reembolso pendiente' })
  })
  it('corregida: no es una devolución, ni en la etiqueta, ni en los conteos, ni en las órdenes', () => {
    const replaced = { ...REGRESSION_ORDERS.find(o => o.pCodeRef === 'T-82319184')!, pCodeRef: 'T-OLD', boardColumnId: 'CORRECTED' }
    expect(financeOf(replaced)).toMatchObject({ amount: 0, originalAmount: 7000, refundedAmount: null, label: 'Corregida', tone: 'neutral' })
    expect(financialBadgeOf(replaced)).toMatchObject({ standing: 'CORRECTED', label: 'Corregida', tone: 'neutral' })
    const { metrics } = buildOrderBoard([...REGRESSION_ORDERS, replaced], BOARD_COLUMNS, BOARD_STATUSES)
    const { metrics: before } = buildOrderBoard(REGRESSION_ORDERS, BOARD_COLUMNS, BOARD_STATUSES)
    expect(metrics).toEqual({ ...before, corrected: 1 })
  })
  it('pagada sin novedades: sin etiqueta financiera', () => {
    expect(get('T-11203789')).toMatchObject({ amount: 7000, label: null })
  })
})

describe('correcciones de la auditoría', () => {
  const { financeOf } = jest.requireActual('./orderBoard') as typeof import('./orderBoard')
  const byId = (id: string) => BOARD_COLUMNS.find(c => c.id === id)

  it('CONCLUIDA no se ofrece a una orden que no está concluida financieramente (el backend la rechazaría)', () => {
    const unpaid = { ...REGRESSION_ORDERS[0], statusOrder: { idStatus: 'st-wait', name: 'ESPERA', state: 0 }, boardColumnId: 'st-wait', settlement: null }
    expect(moveTargetsFrom('st-wait', BOARD_COLUMNS, unpaid).map(c => c.id)).toEqual(['st-accepted', 'st-rejected'])
    expect(canMoveBetween(byId('st-accepted'), byId('st-concluded'), unpaid)).toBe(false)
    expect(canMoveBetween(byId('st-accepted'), byId('st-concluded'), REGRESSION_ORDERS[0])).toBe(true)
  })

  it('el importe de una venta cobrada sale del settlement (neto tras descuento), no del bruto', () => {
    const discounted = { ...REGRESSION_ORDERS[0], totalProductsPrice: 10000, netTotal: 9000,
      settlement: { ...REGRESSION_ORDERS[0].settlement!, originalMinor: '900000', netMinor: '900000' } }
    expect(financeOf(discounted).amount).toBe(9000)
    expect(financeOf({ ...discounted, settlement: null }).amount).toBe(9000)
  })

  it('con filtro activo, las órdenes sin clasificar no se cuelan en el total', () => {
    const odd = { ...REGRESSION_ORDERS[0], pCodeRef: 'T-X', boardColumnId: 'deleted-status' }
    const filtered = buildOrderBoard([...REGRESSION_ORDERS, odd], BOARD_COLUMNS, BOARD_STATUSES, { selectedColumnIds: ['REFUNDED'] })
    expect(filtered.metrics.total).toBe(1)
    expect(filtered.unclassified).toEqual([])
  })
})

describe('métricas desde los totales del servidor (tablero paginado)', () => {
  const counts = {
    'st-wait': { count: 120, refundPending: 0 }, 'st-accepted': { count: 30, refundPending: 0 },
    'st-concluded': { count: 400000, refundPending: 7 }, REFUNDED: { count: 12, refundPending: 0 }, CORRECTED: { count: 5, refundPending: 0 }, 'st-rejected': { count: 9, refundPending: 0 }
  }
  const unclassified = { count: 3, refundPending: 1 }

  it('cuentan todas las ventas del filtro, no solo las páginas cargadas', () => {
    expect(metricsFromCounts(BOARD_COLUMNS, counts, unclassified)).toEqual({ total: 400174, toManage: 150, concluded: 400000, refunded: 12, corrected: 5, rejected: 9, refundPending: 8 })
  })

  it('con filtro de columnas solo suman las elegidas y no las sin clasificar', () => {
    expect(metricsFromCounts(BOARD_COLUMNS, counts, unclassified, ['st-concluded', 'REFUNDED'])).toEqual({ total: 400012, toManage: 0, concluded: 400000, refunded: 12, corrected: 0, rejected: 0, refundPending: 7 })
  })

  it('CORREGIDAS solo se muestra con ventas o al filtrar por ella; las demás, siempre', () => {
    expect([isColumnShown('CORRECTED', 0, []), isColumnShown('CORRECTED', 2, []), isColumnShown('CORRECTED', 0, ['CORRECTED']), isColumnShown('REFUNDED', 0, [])])
      .toEqual([false, true, true, true])
  })

  it('el orden de la vista se traduce al orden del servidor', () => {
    expect(['newest', 'oldest', 'amount-desc', 'amount-asc'].map(s => serverSortOf(s as never))).toEqual(['NEWEST', 'OLDEST', 'AMOUNT_DESC', 'AMOUNT_ASC'])
  })
})

describe('dos dimensiones: seguimiento operativo y situación financiera', () => {
  const [inStage, finalStage, fullyRefunded, pendingRefund] = REGRESSION_ORDERS

  it('una venta cobrada en cualquier etapa sigue viéndose cobrada', () => {
    expect(financialBadgeOf(inStage)).toMatchObject({ standing: 'PAID', label: 'Cobrada', tone: 'success', refundPending: false })
    expect(financialBadgeOf(finalStage)?.standing).toBe('PAID')
  })

  it('devolución total, reembolso pendiente y parcial vienen del settlement del servidor', () => {
    expect(financialBadgeOf(fullyRefunded)).toMatchObject({ standing: 'FULLY_REFUNDED', tone: 'danger' })
    expect(financialBadgeOf(pendingRefund)).toMatchObject({ standing: 'PAID', refundPending: true })
    const partial = { ...inStage, settlement: { ...inStage.settlement!, state: 'PARTIALLY_REFUNDED' as const } }
    expect(financialBadgeOf(partial)).toMatchObject({ label: 'Devuelta parcial', tone: 'warning' })
  })

  it('sin settlement usa el estado financiero (idStatus), nunca la posición del tablero', () => {
    const base = { pCodeRef: 'X', boardColumnId: 'st-accepted', boardStatusId: 'st-accepted' }
    expect(financialBadgeOf({ ...base, statusOrder: { idStatus: 'st-concluded', name: 'CONCLUIDA', state: 4 } })?.standing).toBe('PAID')
    expect(financialBadgeOf({ ...base, statusOrder: { idStatus: 'st-rejected', name: 'RECHAZADA', state: 5 } })?.standing).toBe('CANCELLED')
    expect(financialBadgeOf({ ...base, statusOrder: { idStatus: 'st-accepted', name: 'ACEPTADA', state: 1 } })?.standing).toBe('UNPAID')
    expect(financialBadgeOf({ ...base })).toBeNull()
  })

  it('separa las etapas del comercio de los carriles financieros sin perder el orden', () => {
    const { operational, financial } = splitBoardColumns(BOARD_COLUMNS)
    expect(operational.map(c => c.id)).toEqual(['st-wait', 'st-accepted', 'st-process', 'st-ready'])
    expect(financial.map(c => c.id)).toEqual(['st-concluded', 'REFUNDED', 'CORRECTED', 'st-rejected'])
  })

  it('con más de diez etapas todas quedan en el seguimiento', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...BOARD_COLUMNS[0], id: `st-${i}`, title: `ETAPA ${i}` }))
    expect(splitBoardColumns([...many, ...BOARD_COLUMNS.slice(4)]).operational).toHaveLength(12)
  })

  it('sin etapas personalizadas solo quedan los carriles financieros', () => {
    expect(splitBoardColumns(BOARD_COLUMNS.slice(4)).operational).toEqual([])
  })
})
