import {
  buildSteps, clampQuantities, dispositionFor, effectiveSelection, fullRemainingConflicts, fullRemainingSkippedRestock, invalidDispositionLines,
  isRefundable, missingRequirements, pendingRefundAction, reconcileCash, toLineInputs, withStockFailures
} from './refundFlow'
import { CASH_INELIGIBLE_MESSAGES, describeRefundFailure } from './refundMessages'
import {
  formatMinor, minorDecimal, parseMinor
} from './refundMoney'

jest.mock('pkg-components', () => jest.requireActual('pkg-components/utils/numberLocale'))

const option = (sessionId: string, eligible: boolean) => ({
  sessionId, registerId: 'r', registerName: null, eligible, reason: eligible ? null : 'NOT_OWNER' as const, cashMinor: '100',
  sufficient: null, expectedBalanceMinor: null, balanceAfterMinor: null
})
const failure = (overrides: Partial<Parameters<typeof describeRefundFailure>[0]>) => ({
  code: 'X', kind: 'DEFINITIVE' as const, recovery: 'NONE' as const, verifyByKey: false, operation: 'request' as const, idempotencyKey: 'k', ...overrides
})

describe('refundFlow', () => {
  it('una línea bloqueada o sin disponibles no es devolvible', () => {
    expect(isRefundable({ remainingQuantity: 2 })).toBe(true)
    expect(isRefundable({ remainingQuantity: 2, blockedReason: 'PENDING_REFUND' })).toBe(false)
    expect(isRefundable({ remainingQuantity: 0 })).toBe(false)
  })

  it('FULL_REMAINING toma lo disponible de cada línea no bloqueada; SELECTED acota al máximo', () => {
    const lines = { a: { remainingQuantity: 3 }, b: { remainingQuantity: 2, blockedReason: 'NO_REMAINING' }, c: { remainingQuantity: 0 } }
    expect(effectiveSelection('FULL_REMAINING', lines, {})).toEqual({ a: 3 })
    expect(effectiveSelection('SELECTED', lines, { a: 9, b: 1 })).toEqual({ a: 3 })
    expect(effectiveSelection('SELECTED', lines, { a: 0 })).toEqual({})
  })

  it('recorta cantidades al nuevo máximo y descarta líneas desaparecidas o bloqueadas', () => {
    const same = { a: 1 }
    expect(clampQuantities(same, { a: { remainingQuantity: 2 } })).toBe(same)
    expect(clampQuantities({ a: 3, b: 1, c: 1 }, { a: { remainingQuantity: 1 }, c: { remainingQuantity: 1, blockedReason: 'PENDING_REFUND' } })).toEqual({ a: 1 })
  })

  it('conserva la caja solo si sigue elegible y autoselecciona la única elegible', () => {
    expect(reconcileCash('s1', [option('s1', true), option('s2', true)])).toEqual({ sessionId: 's1', lost: false })
    expect(reconcileCash('s1', [option('s1', false), option('s2', true)])).toEqual({ sessionId: 's2', lost: true })
    expect(reconcileCash(null, [option('s1', true), option('s2', true)])).toEqual({ sessionId: null, lost: false })
    expect(reconcileCash(null, [option('s1', false)])).toEqual({ sessionId: null, lost: false })
  })

  it('enumera lo que falta en el orden de los pasos', () => {
    expect(missingRequirements({ hasSelection: false, reason: ' ', cash: true, cashSessionId: null, unverifiedAttempt: true }))
      .toEqual(['Selecciona al menos un producto', 'Escribe el motivo', 'Elige una caja', 'Verifica el estado del intento anterior'])
    expect(missingRequirements({ hasSelection: true, reason: 'x', cash: false, cashSessionId: null, unverifiedAttempt: false })).toEqual([])
  })
})

describe('refundMessages', () => {
  it('REFUND_CASH_OPERATOR pide cambiar de caja con sus tres acciones', () => {
    const alert = describeRefundFailure(failure({ code: 'REFUND_CASH_OPERATOR', kind: 'AUTHORIZATION', recovery: 'CHANGE_CASH' }), '')
    expect(alert.title).toBe('Esta caja pertenece a otro operador')
    expect(alert.actions).toEqual(['CHANGE_CASH', 'RELOAD_CASH', 'GO_TO_CASH'])
  })

  it('incierto: primero verificar; tras verificar que no existe, reintentar o descartar', () => {
    const uncertain = failure({ code: null, kind: 'UNCERTAIN', recovery: 'RETRY_SAME_KEY', verifyByKey: true })
    expect(describeRefundFailure(uncertain, '').actions).toEqual(['VERIFY'])
    expect(describeRefundFailure(uncertain, '', true).actions).toEqual(['RETRY_SAME_KEY', 'DISCARD'])
    expect(describeRefundFailure({ ...uncertain, operation: 'cancel' }, '').actions).toEqual([])
  })

  it('código sin traducción usa el mensaje del servidor', () => {
    expect(describeRefundFailure(failure({ code: 'REFUND_ALLOCATION' }), 'Asignación inválida').description).toBe('Asignación inválida')
    expect(describeRefundFailure(failure({ code: 'REFUND_STOCK_MISSING', kind: 'RECOVERABLE', recovery: 'FIX_INPUT' }), '').field).toBe('products')
  })

  it('comprobante externo duplicado: mensaje en español sin verificación', () => {
    const alert = describeRefundFailure(failure({ code: 'REFUND_EXTERNAL_REFERENCE_DUPLICATE', operation: 'confirmExternal' }), 'raw')
    expect(alert.title).toBe('Comprobante externo repetido')
    expect(alert.description).toBe('Ese comprobante externo ya está registrado en otra devolución. Revisa la referencia del proveedor.')
    expect(alert.actions).toEqual([])
  })

  it('cada motivo de caja no elegible tiene texto', () => {
    expect(CASH_INELIGIBLE_MESSAGES.NOT_REPRESENTABLE).toContain('denominaciones')
  })
})

describe('refundMoney', () => {
  it('protege BigInt contra valores inválidos', () => {
    expect(parseMinor('12a')).toBeNull()
    expect(parseMinor(null)).toBeNull()
    expect(parseMinor('1.5')).toBeNull()
    expect(minorDecimal('-150')).toBe('-1.50')
    expect(minorDecimal('5')).toBe('0.05')
    expect(formatMinor('abc')).toBe('—')
    expect(formatMinor('123456')).toMatch(/1\.234,56/)
  })
})

describe('refundFlow: destinos y pasos', () => {
  const blocked = { remainingQuantity: 2, disabledDispositions: ['RESTOCK'] }

  it('si la línea no admite RESTOCK el destino por defecto es sin reintegro; lo elegido se respeta', () => {
    expect(dispositionFor({ remainingQuantity: 1 }, undefined)).toBe('RESTOCK')
    expect(dispositionFor(blocked, undefined)).toBe('NO_STOCK')
    expect(dispositionFor(blocked, 'DAMAGED')).toBe('DAMAGED')
    expect(toLineInputs({ a: 1 }, { a: blocked }, {})).toEqual([{ shoppingCartId: 'a', quantity: 1, disposition: 'NO_STOCK' }])
  })

  it('detecta destinos deshabilitados en SELECTED y en FULL_REMAINING', () => {
    expect(invalidDispositionLines({ a: 1 }, { a: blocked }, { a: 'RESTOCK' })).toEqual(['a'])
    expect(invalidDispositionLines({ a: 1 }, { a: blocked }, {})).toEqual([])
    expect(fullRemainingConflicts({ a: blocked, b: { remainingQuantity: 0, disabledDispositions: ['RESTOCK'] } }, 'RESTOCK')).toEqual(['a'])
    expect(fullRemainingConflicts({ a: blocked }, 'NO_STOCK')).toEqual([])
  })

  it('FULL_REMAINING sin reintegro: cuenta solo las líneas que sí podrían volver al inventario', () => {
    const lines = { a: { remainingQuantity: 1 }, b: blocked, c: { remainingQuantity: 0 }, d: { remainingQuantity: 2 } }
    expect(fullRemainingSkippedRestock(lines, 'DAMAGED')).toEqual(['a', 'd'])
    expect(fullRemainingSkippedRestock(lines, 'NO_STOCK')).toEqual(['a', 'd'])
    expect(fullRemainingSkippedRestock(lines, 'RESTOCK')).toEqual([])
  })

  it('marca las líneas rechazadas por inventario sin tocar las demás', () => {
    const lines = { a: { remainingQuantity: 1 }, b: { remainingQuantity: 1 } }
    expect(withStockFailures(lines, {})).toBe(lines)
    const marked = withStockFailures(lines, { a: 'No se registró' })
    expect(marked.a).toEqual({ remainingQuantity: 1, disabledDispositions: ['RESTOCK'], dispositionHint: 'No se registró' })
    expect(marked.b).toBe(lines.b)
  })

  it('devolución pendiente: la acción depende de permisos y de quién la solicitó', () => {
    expect(pendingRefundAction({ canConfirm: true, canCancel: true, isRequester: false })).toBe('confírmala o cancélala en el historial')
    expect(pendingRefundAction({ canConfirm: true, canCancel: false, isRequester: true })).toBe('otra persona con permiso debe confirmarla')
    expect(pendingRefundAction({ canConfirm: true, canCancel: true, isRequester: true })).toBe('otra persona con permiso debe confirmarla; tú puedes cancelarla en el historial')
    expect(pendingRefundAction({ canConfirm: false, canCancel: false, isRequester: false })).toBe('pide a un supervisor que la confirme o cancele')
    expect(pendingRefundAction({ canConfirm: false, canCancel: true, isRequester: null })).toBe('cancélala en el historial o pide a un supervisor que la confirme')
    expect(pendingRefundAction({ canConfirm: true, canCancel: true, isRequester: null })).toContain('alguien distinto de quien la solicitó')
  })

  it('pasos: actual, pendiente, bloqueado con motivo y completado', () => {
    const base = { hasSelection: false, productsBlocked: null, reasonDone: false, cash: true, cashSessionId: null, noEligibleCash: false, completed: false }
    expect(buildSteps(base).map(step => step.status)).toEqual(['current', 'pending', 'pending', 'pending'])
    const blockedCash = buildSteps({ ...base, hasSelection: true, reasonDone: true, noEligibleCash: true })
    expect(blockedCash[2]).toEqual({ id: 'cash', label: 'Caja', status: 'blocked', reason: 'No hay cajas que puedan entregar el efectivo' })
    expect(blockedCash[3].status).toBe('current')
    expect(buildSteps({ ...base, hasSelection: true, productsBlocked: 'Elige destino' })[0]).toMatchObject({ status: 'blocked', reason: 'Elige destino' })
    expect(buildSteps({ ...base, cash: false })[2]).toMatchObject({ label: 'Método', status: 'done' })
    expect(buildSteps({ ...base, completed: true }).every(step => step.status === 'done')).toBe(true)
  })
})
