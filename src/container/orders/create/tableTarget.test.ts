import {
 resolveTableTarget, sendOrderToTable, type TargetFloorTable 
} from './tableTarget'

const table = (overrides: Partial<TargetFloorTable> = {}): TargetFloorTable => ({
  tableId: 't3', tableName: 'Mesa 3', status: 'AVAILABLE', restricted: false, linkedTo: null, session: null, ...overrides
})

describe('resolveTableTarget: a qué cuenta va un pedido enviado desde el POS', () => {
  it('mesa libre: se abrirá su cuenta al primer envío y el POS se queda en la mesa', () => {
    expect(resolveTableTarget(table())).toEqual({ ok: true, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3', stay: true } })
  })

  it('mesa con cuenta (abierta o por cobrar): esa cuenta', () => {
    const session = { sessionId: 's3', tableId: 't3', tables: [{ tableId: 't3', tableName: 'Mesa 3' }] }
    expect(resolveTableTarget(table({ status: 'OCCUPIED', session }))).toEqual({ ok: true, mode: { kind: 'order', sessionId: 's3', tableId: 't3', tableName: 'Mesa 3', stay: true } })
    expect(resolveTableTarget(table({ status: 'PAYMENT_PENDING', session })).ok).toBe(true)
  })

  it('mesa unida a un grupo: la cuenta del grupo, en su mesa principal, con el nombre del grupo', () => {
    const session = { sessionId: 's1', tableId: 't1', tables: [{ tableId: 't1', tableName: 'Mesa 1' }, { tableId: 't3', tableName: 'Mesa 3' }] }
    expect(resolveTableTarget(table({ status: 'OCCUPIED', linkedTo: { tableId: 't1', tableName: 'Mesa 1' }, session })))
      .toEqual({ ok: true, mode: { kind: 'order', sessionId: 's1', tableId: 't1', tableName: 'Mesa 1 + Mesa 3', stay: true } })
  })

  it('rechaza mesas desactivadas, de otro empleado o con un estado incoherente', () => {
    expect(resolveTableTarget(table({ status: 'INACTIVE' }))).toEqual({ ok: false, reason: 'La Mesa 3 está desactivada.' })
    expect(resolveTableTarget(table({ status: 'OCCUPIED', restricted: true }))).toEqual({ ok: false, reason: 'La Mesa 3 la atiende otro empleado.' })
    expect(resolveTableTarget(table({ status: 'OCCUPIED' })).ok).toBe(false)
    expect(resolveTableTarget(table({ linkedTo: { tableId: 't1', tableName: 'Mesa 1' } })).ok).toBe(false)
  })
})

describe('sendOrderToTable', () => {
  const items = [{ pId: 'p1', quantity: 2 }]
  const deps = () => ({
    open: jest.fn(async () => ({ success: true, session: { sessionId: 'new' } })),
    addItems: jest.fn(async () => ({ success: true })),
    onOpened: jest.fn()
  })

  it('cuenta existente: agrega sin abrir', async () => {
    const d = deps()
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: 's3', tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('sent')
    expect(d.open).not.toHaveBeenCalled()
    expect(d.addItems).toHaveBeenCalledWith({ sessionId: 's3', items })
  })

  it('mesa libre: abre, recuerda la cuenta y agrega a ella', async () => {
    const d = deps()
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('sent')
    expect(d.open).toHaveBeenCalledWith({ tableId: 't3' })
    expect(d.onOpened).toHaveBeenCalledWith('new')
    expect(d.addItems).toHaveBeenCalledWith({ sessionId: 'new', items })
  })

  it('si no se pudo abrir (p. ej. otro la abrió antes) no agrega y conserva el carrito', async () => {
    const d = deps()
    d.open.mockResolvedValueOnce({ success: false, session: null } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('failed')
    expect(d.addItems).not.toHaveBeenCalled()
    expect(d.onOpened).not.toHaveBeenCalled()
  })

  it('si falla el pedido tras abrir, la cuenta abierta queda recordada para reintentar', async () => {
    const d = deps()
    d.addItems.mockResolvedValueOnce({ success: false } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('failed')
    expect(d.onOpened).toHaveBeenCalledWith('new')
  })

  it('carrito vacío: no hace nada', async () => {
    const d = deps()
    await expect(sendOrderToTable({ ...d, items: [], mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('failed')
    expect(d.open).not.toHaveBeenCalled()
  })
})
