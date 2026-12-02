import {
  afterTableSend, canOfferSendToTable, cartAfterSend, createAttemptKeys, createSingleFlight, resolveTableTarget, saleSubmitBlocker, sendOrderToTable,
  shouldRememberOpened, tableSendBlocker, type TableSendCart, type TargetFloorTable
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

  it('otro abrió la mesa mientras tanto (TABLE_ALREADY_OPEN): pide elegir de nuevo, no reintenta abrir', async () => {
    const d = deps()
    d.open.mockResolvedValueOnce({ success: false, code: 'TABLE_ALREADY_OPEN', session: null } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('reselect')
    expect(d.addItems).not.toHaveBeenCalled()
  })

  it('la mesa se unió a un grupo o la cuenta ya no está activa: pide elegir de nuevo', async () => {
    const d = deps()
    d.open.mockResolvedValueOnce({ success: false, code: 'TABLE_LINKED', session: null } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('reselect')
    d.addItems.mockResolvedValueOnce({ success: false, code: 'TABLE_SESSION_NOT_ACTIVE' } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: 's-old', tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('reselect')
    d.addItems.mockResolvedValueOnce({ success: false, code: 'NETWORK_ERROR' } as never)
    await expect(sendOrderToTable({ ...d, items, mode: { kind: 'order', sessionId: 's3', tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('failed')
  })

  it('la misma ronda tras otro envío intermedio, o tras reset, es un pedido nuevo (clave nueva)', () => {
    let n = 0
    const keys = createAttemptKeys(() => `k${++n}`)
    expect(keys.keyFor('A')).toBe('k1')
    expect(keys.keyFor('A')).toBe('k1')
    expect(keys.keyFor('B')).toBe('k2')
    expect(keys.keyFor('A')).toBe('k3')
    keys.reset()
    expect(keys.keyFor('A')).toBe('k4')
  })

  it('mesa libre con cliente: la cuenta se abre con ese cliente', async () => {
    const d = deps()
    await sendOrderToTable({ ...d, items, clientId: 'c9', mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })
    expect(d.open).toHaveBeenCalledWith({ tableId: 't3', clientId: 'c9' })
  })

  it('reintento del mismo carrito tras perder la respuesta: misma requestKey; otro carrito: clave nueva', async () => {
    const d = deps()
    let n = 0
    const keys = createAttemptKeys(() => `k${++n}`)
    const mode = { kind: 'order' as const, sessionId: 's3', tableId: 't3', tableName: 'Mesa 3' }
    const sentKeys: Array<string | undefined> = []
    // The first answer is lost (applied in the backend, NETWORK_ERROR here).
    const addItems = async (input: { requestKey?: string }): Promise<{ success: boolean, code: string | null }> => {
      sentKeys.push(input.requestKey)

      return sentKeys.length === 1 ? { success: false, code: 'NETWORK_ERROR' } : { success: true, code: null }
    }
    await expect(sendOrderToTable({ ...d, addItems, items, mode, keyFor: keys.keyFor })).resolves.toBe('failed')
    await expect(sendOrderToTable({ ...d, addItems, items, mode, keyFor: keys.keyFor })).resolves.toBe('sent')
    await sendOrderToTable({ ...d, addItems, items: [{ pId: 'p1', quantity: 3 }], mode, keyFor: keys.keyFor })
    keys.reset()
    await sendOrderToTable({ ...d, addItems, items, mode, keyFor: keys.keyFor })
    expect(sentKeys).toEqual(['k1', 'k1', 'k2', 'k3'])
  })

  it('carrito vacío: no hace nada', async () => {
    const d = deps()
    await expect(sendOrderToTable({ ...d, items: [], mode: { kind: 'order', sessionId: null, tableId: 't3', tableName: 'Mesa 3' } })).resolves.toBe('failed')
    expect(d.open).not.toHaveBeenCalled()
  })
})

describe('tableSendBlocker: lo que una cuenta de mesa no puede llevar', () => {
  const cart = (overrides: Partial<TableSendCart> = {}): TableSendCart => ({
    lines: [{ pId: 'p1', pName: 'Pizza', ProQuantity: 2, free: false }], discountPercent: 0, discountAmount: 0, delivery: 0, pendingOrderId: null, cartLocked: false, ...overrides
  })

  it('carrito normal a precio de catálogo: se puede enviar', () => {
    expect(tableSendBlocker(cart())).toBeNull()
    expect(tableSendBlocker(cart({ delivery: '', discountPercent: '0', discountAmount: undefined }))).toBeNull()
  })

  it('orden en espera retomada: no se envía (seguiría reservada y se completaría con otra venta)', () => {
    expect(tableSendBlocker(cart({ pendingOrderId: '12' }))).toBe('Cobra o vuelve a poner en espera la orden retomada antes de enviarla a una mesa.')
  })

  it('cobro en curso: no se envía', () => {
    expect(tableSendBlocker(cart({ cartLocked: true }))).toBe('Hay un cobro en curso: espera a que termine antes de enviar a una mesa.')
  })

  it('cortesía, descuento (porcentaje o monto) o envío: no se envía', () => {
    const message = 'La mesa se cobra a precio de catálogo: quita cortesías, descuento y envío.'
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p1', pName: 'Pizza', ProQuantity: 1, free: true }] }))).toBe(message)
    expect(tableSendBlocker(cart({ discountPercent: 10 }))).toBe(message)
    expect(tableSendBlocker(cart({ discountAmount: 2500.5 }))).toBe(message)
    expect(tableSendBlocker(cart({ delivery: '3000' }))).toBe(message)
  })

  it('línea sin producto identificado o extra fraccionario: no se envía (se perdería); extras en 0 no cuentan', () => {
    expect(tableSendBlocker(cart({ lines: [{ pName: 'Pizza', ProQuantity: 1 }] }))).toBe('Hay un producto sin identificar en el carrito: quítalo antes de enviar a una mesa.')
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p1', pName: 'Pizza', ProQuantity: 1, dataExtra: [{ quantity: 0.5 }] }] }))).toBe('Las mesas solo admiten cantidades enteras: ajusta Pizza.')
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p1', pName: 'Pizza', ProQuantity: 1, dataExtra: [{ quantity: 0 }, { quantity: 2 }] }] }))).toBeNull()
  })

  it('cantidades no enteras o menores que 1: no se envía (la mesa solo lleva enteros)', () => {
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p2', pName: 'Queso', ProQuantity: 1.5 }] }))).toBe('Las mesas solo admiten cantidades enteras: ajusta Queso.')
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p2', pName: 'Queso', ProQuantity: 0.25 }] }))).toBe('Las mesas solo admiten cantidades enteras: ajusta Queso.')
    expect(tableSendBlocker(cart({ lines: [{ pId: 'p9', ProQuantity: 0 }] }))).toBe('Las mesas solo admiten cantidades enteras: ajusta un producto.')
  })
})

describe('decisiones del envío a mesa', () => {
  it('en modo pedido para mesa no se cobra; en cobro de mesa o venta normal sí', () => {
    expect(saleSubmitBlocker({ kind: 'order' })).toBe('Estás armando un pedido para la mesa: envíalo a la mesa o sal del modo mesa para cobrar.')
    expect(saleSubmitBlocker({ kind: 'charge' })).toBeNull()
    expect(saleSubmitBlocker(null)).toBeNull()
  })

  it('la cuenta abierta solo se recuerda si el POS sigue en esa mesa', () => {
    expect(shouldRememberOpened({ kind: 'order', tableId: 't3' }, 't3')).toBe(true)
    expect(shouldRememberOpened({ kind: 'order', tableId: 't5' }, 't3')).toBe(false)
    expect(shouldRememberOpened({ kind: 'charge', tableId: 't3' }, 't3')).toBe(false)
    expect(shouldRememberOpened(null, 't3')).toBe(false)
  })

  it('"Enviar a mesa" solo se ofrece fuera del modo mesa y con permiso', () => {
    expect(canOfferSendToTable({ canSendToTable: true, tableMode: null })).toBe(true)
    expect(canOfferSendToTable({ canSendToTable: true, tableMode: { kind: 'order' } })).toBe(false)
    expect(canOfferSendToTable({ canSendToTable: false, tableMode: null })).toBe(false)
  })

  it('tras enviar: elegida desde el POS se queda en la mesa; desde el salón se cierra', () => {
    expect(afterTableSend({ kind: 'order', sessionId: 's1', tableId: 't1', tableName: 'Mesa 1', stay: true })).toBe('stay')
    expect(afterTableSend({ kind: 'order', sessionId: 's1', tableId: 't1', tableName: 'Mesa 1' })).toBe('close')
  })

  it('un envío a la vez: el segundo mientras corre el primero no se ejecuta', async () => {
    const flight = createSingleFlight()
    let release = (): void => undefined
    const first = flight.run(() => new Promise<string>(resolve => { release = () => { resolve('first') } }))
    const task = jest.fn(async () => 'second')
    await expect(flight.run(task)).resolves.toBeNull()
    expect(task).not.toHaveBeenCalled()
    release()
    await expect(first).resolves.toBe('first')
    await expect(flight.run(task)).resolves.toBe('second')
  })

  it('el carrito se vacía solo si sigue siendo lo enviado', () => {
    const sent = [{ pId: 'p1', quantity: 2 }]
    expect(cartAfterSend(sent, [{ pId: 'p1', quantity: 2 }])).toBe('clear')
    expect(cartAfterSend(sent, [{ pId: 'p1', quantity: 2 }, { pId: 'p2', quantity: 1 }])).toBe('keep')
    expect(cartAfterSend(sent, [{ pId: 'p1', quantity: 3 }])).toBe('keep')
  })
})
