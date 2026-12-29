import type {
  CancelUnpaidOrderInput, ConfirmExternalSaleCancellationInput, RequestCancellationManualReviewInput,
  RequestFullSaleCancellationInput, SaleCancellationView, WithdrawPendingSaleCancellationInput
} from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

import { formatMinor } from '../refunds/refundMoney'

/** Estado financiero de la cancelación (proyección del servidor) → etiqueta y tono del chip. */
export const CANCELLATION_STATUS: Readonly<Record<string, { label: string, tone: StatusTone }>> = {
  NOT_CONCLUDED: { label: 'Pedido sin concluir', tone: 'review' },
  RECONCILIATION_REQUIRED: { label: 'Requiere conciliación', tone: 'failed' },
  UNSUPPORTED_PAYMENT: { label: 'Medio de pago no compatible', tone: 'failed' },
  CHARGES_REQUIRE_MANUAL_RECONCILIATION: { label: 'Diferencia en el cobro', tone: 'failed' },
  PENDING_OTHER_REFUND: { label: 'Otra devolución pendiente', tone: 'pending' },
  ELIGIBLE: { label: 'Apta para cancelar', tone: 'success' },
  PENDING_EXTERNAL: { label: 'Devolución externa pendiente', tone: 'pending' },
  FINANCIALLY_CANCELLED: { label: 'Cancelada', tone: 'expired' },
  ALREADY_REFUNDED: { label: 'Ya devuelta', tone: 'expired' },
  PENDING_WITHDRAWN: { label: 'Solicitud retirada', tone: 'review' },
  ORDER_REJECTED: { label: 'Pedido rechazado', tone: 'expired' }
}

export const statusOf = (value: string): { label: string, tone: StatusTone } =>
  CANCELLATION_STATUS[value] ?? { label: value.replaceAll('_', ' ').toLowerCase(), tone: 'review' }

/** Observaciones del servidor en lenguaje del operador (las desconocidas se muestran con su código). */
export const ISSUE_NAMES: Readonly<Record<string, string>> = {
  CANCELLATION_FULL_SETTLEMENT_AUDIT_FAILED: 'La conciliación de reembolsos no está completa.',
  CANCELLATION_READ_SNAPSHOT_INCONSISTENT: 'Hay diferencias entre los saldos y los movimientos.',
  CANCELLATION_REFUND_LINK_PENDING: 'Falta enlazar la operación con su devolución.',
  CANCELLATION_CHARGES_REQUIRE_MANUAL_RECONCILIATION: 'El cobro no cuadra con la mercancía, la propina y el domicilio: requiere revisión manual.',
  CANCELLATION_RETAINED_CHARGES_NOT_ACKNOWLEDGED: 'Los cargos que no se devuelven cambiaron o no se confirmaron. Revísalos y confirma de nuevo.',
  CANCELLATION_PAYMENT_UNSUPPORTED: 'La venta no tiene un único cobro confirmado (pagos mixtos o sin cobro).',
  CANCELLATION_ORIGINAL_CASH_NOT_RECONCILED: 'El cobro original no cuadra con los movimientos de caja.',
  CANCELLATION_LEGACY_SALE: 'Venta histórica sin total neto verificable.',
  PROVIDER_SETTLEMENT_UNVERIFIED: 'Falta conciliar la devolución con el extracto del proveedor.',
  CANCELLATION_OPERATION_RECOVERY_REQUIRED: 'La operación se interrumpió y necesita recuperación.',
  CANCELLATION_OPERATION_NEEDS_REVIEW: 'La operación está en revisión manual.',
  CANCELLATION_OPERATION_PREPARED: 'La operación quedó preparada sin terminar.',
  CANCELLATION_OPERATION_LINK_FAILED: 'La devolución se registró pero no se pudo enlazar a la operación.',
  REFUND_AMOUNT_INVALID: 'El importe de la devolución no es válido.',
  REFUND_AMOUNT_MISMATCH: 'El importe de la devolución no coincide con el del pago.',
  REFUND_CASH_MOVEMENT_COUNT: 'La devolución en efectivo no tiene un único movimiento de caja.',
  REFUND_CASH_MOVEMENT_MISMATCH: 'El movimiento de caja no coincide con la devolución.',
  REFUND_CASH_TENDERED_MISMATCH: 'El efectivo entregado no coincide con la devolución.',
  REFUND_CASH_ZERO_MOVEMENT: 'Hay un movimiento de caja donde no se entregó efectivo.',
  REFUND_DUPLICATE_HEADER: 'La devolución aparece repetida.',
  REFUND_METHOD_MISMATCH: 'El medio de la devolución no coincide con el del cobro.',
  REFUND_MOVEMENT_DUPLICATE: 'El movimiento de caja está repetido.',
  REFUND_NONCASH_CHANGE_INVALID: 'Un pago sin efectivo registra cambio o efectivo recibido.',
  REFUND_NONCASH_HAS_CASH_MOVEMENT: 'Un pago sin efectivo registra un movimiento de caja.',
  REFUND_NOT_COMPLETED: 'La devolución no está completada.',
  REFUND_ORIGINAL_COLLECTION_INVALID: 'El cobro original no es válido.',
  REFUND_PAYMENT_LINK_INVALID: 'La devolución no está bien enlazada con su pago.',
  REFUND_PAYMENT_MISSING_OR_INVALID: 'Falta el pago de la devolución o no es válido.',
  REFUND_SETTLEMENT_ARITHMETIC: 'Las cifras de la liquidación no cuadran.',
  REFUND_TENANT_MISMATCH: 'Hay registros que no pertenecen a esta tienda.'
}
export const PAYMENT_LABELS: Readonly<Record<string, string>> = {
  CASH: 'Efectivo', CARD: 'Tarjeta', BANK_TRANSFER: 'Transferencia', DIGITAL_WALLET: 'Billetera digital', OTHER: 'Otro medio', UNKNOWN: 'Sin clasificar', MIXED: 'Varios medios'
}

export const issueText = (issue: string): string => ISSUE_NAMES[issue.split(':')[0]] ?? issue

type Blocker = SaleCancellationView['blockers'][number]
/** Motivo concreto (servidor) con importe: qué pasó, cuánto, por qué y qué hacer. */
export function blockerText ({ code, amountMinor }: Blocker): string {
  const amount = formatMinor(amountMinor)
  switch (code) {
    case 'CANCELLATION_UNEXPLAINED_CHARGE':
      return `Diferencia de ${amount} entre lo cobrado y la suma de mercancía, propina y domicilio. Requiere revisión de un supervisor.`
    case 'CANCELLATION_SETTLEMENT_MISMATCH':
      return `Lo recibido difiere en ${amount} de lo aplicado al cobro sin un redondeo de efectivo que lo explique. Requiere revisión de un supervisor.`
    default:
      return ISSUE_NAMES.CANCELLATION_CHARGES_REQUIRE_MANUAL_RECONCILIATION
  }
}

/** Cargo que la cancelación conserva (no se devuelve al cliente). */
export interface RetainedCharge { key: 'tip' | 'delivery', label: string, minor: string }
/**
 * Propina y domicilio que la cancelación conserva, según el servidor. null si no hay (o no se puede solicitar).
 * `totalMinor` es exactamente `excludedChargesMinor`: es lo que el servidor exige confirmar.
 */
export function retainedCharges (view: Pick<SaleCancellationView, 'canRequest' | 'excludedChargesMinor' | 'charges'> | null):
  { totalMinor: string, items: RetainedCharge[], explanation: string } | null {
  if (view === null || !view.canRequest) {return null}
  const total = view.excludedChargesMinor
  if (total === null || total === '0') {return null}
  const positive = (minor: string | null | undefined): minor is string => typeof minor === 'string' && /^\d+$/.test(minor) && minor !== '0'
  const tip = view.charges?.tipMinor
  const delivery = view.charges?.deliveryMinor
  const items: RetainedCharge[] = [
    ...(positive(tip) ? [{ key: 'tip' as const, label: 'propina', minor: tip }] : []),
    ...(positive(delivery) ? [{ key: 'delivery' as const, label: 'domicilio', minor: delivery }] : [])
  ]
  const explanation = [
    ...(items.some(i => i.key === 'tip') ? ['La propina pertenece a los trabajadores y sigue registrada en Propinas por pagar.'] : []),
    ...(items.some(i => i.key === 'delivery') ? ['El domicilio corresponde a un servicio ya cobrado y no se revierte con la mercancía.'] : [])
  ].join(' ')
  return { totalMinor: total, items: items.length > 0 ? items : [{ key: 'tip', label: 'cargos', minor: total }], explanation }
}

/** Observaciones: el aviso genérico de cargos se sustituye por sus motivos concretos cuando el servidor los da. */
export function observations (view: Pick<SaleCancellationView, 'issues' | 'blockers'>): string[] {
  const blockers = view.blockers ?? []
  const generic = 'CANCELLATION_CHARGES_REQUIRE_MANUAL_RECONCILIATION'
  const rest = view.issues.filter(issue => !(blockers.length > 0 && issue.split(':')[0] === generic)).map(issueText)
  return [...blockers.map(blockerText), ...rest]
}

export const FISCAL_LABELS: Readonly<Record<string, string>> = {
  NOT_EVALUATED: 'Se define al cerrar la cancelación',
  NOT_REQUIRED: 'No aplica (no se movió dinero)',
  CREDIT_NOTE_PENDING: 'Nota crédito pendiente',
  CREDIT_NOTE_ISSUED: 'Nota crédito registrada'
}

export const PHASE_LABELS: Readonly<Record<string, string>> = {
  PREPARED: 'Preparada', RECOVERY_REQUIRED: 'Interrumpida', NEEDS_REVIEW: 'En revisión manual',
  PENDING_EXTERNAL: 'Esperando abono externo', OPERATOR_CONFIRMED: 'Confirmada por el operador',
  PROVIDER_VERIFIED: 'Conciliada con el proveedor', RECORDED_CASH: 'Entregada en efectivo',
  ORDER_REJECTED: 'Pedido rechazado', WITHDRAWN: 'Retirada'
}

export const NEXT_ACTION_LABELS: Readonly<Record<string, string>> = {
  VERIFY_PROVIDER: 'Conciliar con el proveedor',
  ISSUE_CREDIT_NOTE: 'Registrar nota crédito',
  CONFIRM_EXTERNAL: 'Confirmar abono externo',
  RECOVER: 'Recuperar operación interrumpida',
  MANUAL_REVIEW: 'Revisión manual'
}

/** Siguiente paso posterior al pago, a partir de la fase y del estado fiscal. */
export type FollowUpStep = 'CONFIRM_EXTERNAL' | 'VERIFY_PROVIDER' | 'ISSUE_CREDIT_NOTE' | 'RECOVER' | 'CLOSE_REVIEW' | 'CLOSED' | null
export function followUpStep (view: Pick<SaleCancellationView, 'operationPhase' | 'fiscalStatus'> | null): FollowUpStep {
  if (view === null || view.operationPhase === null) {return null}
  switch (view.operationPhase) {
    case 'PENDING_EXTERNAL': return 'CONFIRM_EXTERNAL'
    case 'OPERATOR_CONFIRMED': return 'VERIFY_PROVIDER'
    case 'PREPARED':
    case 'RECOVERY_REQUIRED': return 'RECOVER'
    case 'NEEDS_REVIEW': return 'CLOSE_REVIEW'
    case 'RECORDED_CASH':
    case 'PROVIDER_VERIFIED': return view.fiscalStatus === 'CREDIT_NOTE_PENDING' ? 'ISSUE_CREDIT_NOTE' : 'CLOSED'
    default: return null
  }
}

/**
 * @param view Cancelación.
 * @returns si alguna parte de la devolución vuelve por un medio electrónico
 */
export const isElectronicRefund = (view: Pick<SaleCancellationView, 'latestCancellationRefund'>): boolean =>
  view.latestCancellationRefund?.legs?.some(leg => leg.paymentKind !== 'CASH') === true

/**
 * Pasos visibles después de solicitar: dónde está la cancelación hasta su cierre fiscal.
 * Efectivo: entrega → nota crédito. Externo: solicitud → operador → proveedor → nota crédito.
 */
export function lifecycleSteps (view: SaleCancellationView): Array<{ id: string, label: string, status: 'done' | 'current' | 'pending' }> {
  // Venta mixta: si algo vuelve por un medio electrónico, el recorrido es el externo aunque también salga efectivo.
  const cash = view.paymentKind === 'CASH' && !isElectronicRefund(view)
  const phase = view.operationPhase
  const fiscalDone = view.fiscalStatus === 'CREDIT_NOTE_ISSUED'
  const order = cash
    ? [['paid', 'Efectivo entregado'], ['fiscal', 'Nota crédito']]
    : [['requested', 'Solicitud'], ['operator', 'Abono confirmado'], ['provider', 'Conciliado con proveedor'], ['fiscal', 'Nota crédito']]
  const reached = new Set<string>(['requested'])
  if (phase === 'RECORDED_CASH') {reached.add('paid')}
  if (phase === 'OPERATOR_CONFIRMED' || phase === 'PROVIDER_VERIFIED') {reached.add('operator')}
  if (phase === 'PROVIDER_VERIFIED') {reached.add('provider')}
  if (fiscalDone) {reached.add('fiscal')}
  let current = false
  return order.map(([id, label]) => {
    if (reached.has(id)) {return { id, label, status: 'done' as const }}
    if (!current) {current = true; return { id, label, status: 'current' as const }}
    return { id, label, status: 'pending' as const }
  })
}

/** Intento financiero guardado ANTES de enviar: si la respuesta se pierde, se reintenta con la misma clave y datos. */
export type CancellationAttempt =
  | { action: 'requestFull', reference: string, input: RequestFullSaleCancellationInput, cashName?: string | null }
  | { action: 'confirmExternal', reference: string, input: ConfirmExternalSaleCancellationInput }
  | { action: 'withdrawPending', reference: string, input: WithdrawPendingSaleCancellationInput }
  | { action: 'cancelUnpaid', reference: string, input: CancelUnpaidOrderInput }
  | { action: 'requestManualReview', reference: string, input: RequestCancellationManualReviewInput }

const ATTEMPT_ACTIONS = ['requestFull', 'confirmExternal', 'withdrawPending', 'cancelUnpaid', 'requestManualReview']

export function isStoredAttempt (raw: unknown): raw is CancellationAttempt {
  if (raw === null || typeof raw !== 'object') {return false}
  const value = raw as { action?: unknown, reference?: unknown, input?: { idempotencyKey?: unknown } }
  return typeof value.reference === 'string' && value.reference.length > 0 &&
    typeof value.input === 'object' && value.input !== null &&
    typeof value.input.idempotencyKey === 'string' && value.input.idempotencyKey.length > 0 &&
    ATTEMPT_ACTIONS.includes(String(value.action))
}

/** Huella del intento sin la clave: dos intentos son «el mismo» si piden exactamente lo mismo. */
export function attemptFingerprint (value: CancellationAttempt): string {
  const rest = Object.fromEntries(Object.entries(value.input).filter(([name]) => name !== 'idempotencyKey'))
  return JSON.stringify({ action: value.action, reference: value.reference, input: rest })
}

/** La respuesta no descarta una operación incompleta: el intento se conserva para conciliarlo. */
export function needsReconciliation (view: SaleCancellationView, reference: string): boolean {
  return view.saleReference !== reference ||
    view.operationPhase === 'RECOVERY_REQUIRED' || view.operationPhase === 'PREPARED' ||
    view.issues.includes('CANCELLATION_REFUND_LINK_PENDING') ||
    view.issues.some(issue => issue.startsWith('CANCELLATION_OPERATION_LINK_FAILED'))
}

/** Fecha local `YYYY-MM-DD` (input type=date) → ISO al mediodía local: evita que la zona horaria cambie el día. */
export function dateInputToIso (value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {return null}
  const date = new Date(`${value}T12:00:00`)
  if (Number.isNaN(date.getTime())) {return null}
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  if (value === today) {return now.toISOString()}
  return value > today ? null : date.toISOString()
}
