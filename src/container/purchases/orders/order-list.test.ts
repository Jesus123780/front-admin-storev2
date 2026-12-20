import type { PurchaseOrder, PurchaseOrderStatus } from 'npm-pkg-hook'

import {
  deliveryHint, type OrderPermissions, orderUnits, orderUrl, primaryAction, readOrderView, relatedLinks
} from './order-list'

const makeOrder = (status: PurchaseOrderStatus): PurchaseOrder => ({
  id: 'order/4', number: 4, thirdPartyId: 'p-1', status,
  lines: [{ qtyOrdered: 5, qtyReceived: status === 'RECEIVED' ? 5 : status === 'PARTIALLY_RECEIVED' ? 2 : 0 }]
} as PurchaseOrder)

const can: OrderPermissions = {
  create: true, edit: true, approve: true, receive: true, close: true, cancel: true,
  supplier: true, products: true, movements: true, receipts: true, invoices: true, payables: true
}

describe('Entrega prevista', () => {
  it.each([
    ['2026-12-30', '1 día de retraso'],
    ['2026-12-25', '6 días de retraso'],
    ['2026-12-31', 'Hoy'],
    ['2027-01-01', 'Mañana'],
    ['2027-01-07', 'En 7 días'],
    ['2027-01-08', undefined],
    [null, undefined]
  ])('%s se compara por día calendario, aun entre años', (expectedDate, label) => {
    expect(deliveryHint({ status: 'APPROVED', expectedDate }, '2026-12-31')?.label).toBe(label)
    expect(deliveryHint({ status: 'PARTIALLY_RECEIVED', expectedDate }, '2026-12-31')?.label).toBe(label)
  })

  it.each(['DRAFT', 'CANCELLED', 'RECEIVED', 'CLOSED'] as const)('%s no genera falsos retrasos', status => {
    expect(deliveryHint({ status, expectedDate: '2026-12-17' }, '2026-12-31')).toBeNull()
  })

  it('suma cantidades, no filas, y evita divisiones por cero o recepciones sin saldo', () => {
    const order = makeOrder('PARTIALLY_RECEIVED')
    expect(orderUnits({ lines: [...order.lines, ...makeOrder('RECEIVED').lines] })).toEqual({ ordered: 10, received: 7, remaining: 3 })
    expect(orderUnits({ lines: [] })).toBeNull()
    expect(primaryAction({ ...order, lines: [] }, can).kind).toBe('detail')
    expect(primaryAction({ ...order, lines: makeOrder('RECEIVED').lines }, can).kind).toBe('detail')
  })
})

describe('Dirección del listado', () => {
  it('conserva la búsqueda, paginación y detalle al navegar y elimina filtros incompatibles', () => {
    const view = { filter: 'OVERDUE' as const, page: 3, search: 'Pan & café', orderId: 'oc/4', history: true }
    const href = orderUrl(view, '?status=DRAFT&other=keep')
    const params = new URL(href, 'https://example.test').searchParams
    expect(params.get('other')).toBe('keep')
    expect(params.has('status')).toBe(false)
    expect(readOrderView(params)).toEqual(view)
  })

  it('descarta estados y páginas fuera de los límites del servidor', () => {
    expect(readOrderView(new URLSearchParams('status=FAKE&page=300000000&history=1'))).toEqual({
      filter: 'ALL', page: 1, orderId: null, history: false, search: ''
    })
  })
})

describe('Permisos y vínculos', () => {
  it.each([
    ['APPROVED', 'receive'], ['PARTIALLY_RECEIVED', 'receive'], ['DRAFT', 'edit'], ['RECEIVED', 'receipts']
  ] as const)('%s conserva detalle si la operación está restringida', (status, permission) => {
    expect(primaryAction(makeOrder(status), { ...can, [permission]: false }).label).toBe('Ver detalle')
  })

  it('las facturas y recepciones se vinculan por orden y la cartera por proveedor', () => {
    const links = relatedLinks(makeOrder('RECEIVED'), can)
    expect(links.map(link => link.href)).toEqual([
      '/suppliers?supplier=p-1', '/suppliers?supplier=p-1&view=products',
      '/purchases/receipts?order=order%2F4&number=4', '/purchases/receipts?order=order%2F4&number=4&focus=movements',
      '/purchases/invoices?order=order%2F4&number=4', '/purchases/payables?supplier=p-1'
    ])
    expect(relatedLinks(makeOrder('DRAFT'), { ...can, supplier: false, payables: false })).toEqual([])
    expect(relatedLinks(makeOrder('RECEIVED'), { ...can, supplier: false, receipts: false }).map(link => link.key)).toEqual(['invoices', 'payables'])
  })
})
