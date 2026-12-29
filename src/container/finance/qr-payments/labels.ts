import type { WalletAttemptStatus, WalletCheckout } from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

export const ATTEMPT_LABEL: Record<WalletAttemptStatus, { label: string, tone: StatusTone }> = {
  REQUESTING: { label: 'Generando QR', tone: 'progress' },
  PENDING: { label: 'Esperando el pago', tone: 'pending' },
  RELEASED: { label: 'La caja dejó de esperarlo', tone: 'expired' },
  APPROVED: { label: 'Confirmado por Nequi', tone: 'success' },
  CANCELLED: { label: 'Cancelado', tone: 'failed' },
  FAILED: { label: 'Sin QR o cerrado a mano', tone: 'failed' },
  REVERSAL_REQUIRED: { label: 'Requiere reverso', tone: 'review' },
  REVERSING: { label: 'Reverso sin confirmar', tone: 'review' },
  REVERSED: { label: 'Devuelto', tone: 'refunded' },
  REVIEW: { label: 'Por revisar', tone: 'review' }
}

export const INCIDENT_LABEL: Record<string, string> = {
  LATE_PAYMENT: 'Pagaron un QR que ya no se esperaba',
  AMOUNT_MISMATCH: 'El valor pagado no coincide',
  EXTERNAL_ID_REUSED: 'Pago ya usado en otro cobro',
  EXTERNAL_ID_MISSING: 'Pago sin identificador',
  UNKNOWN_RESPONSE: 'Respuesta desconocida de Nequi',
  UNCONFIRMED: 'Pago sin confirmar',
  REVERSAL_UNCONFIRMED: 'Reverso sin respuesta',
  REVERSAL_REJECTED: 'Nequi rechazó el reverso',
  PAID_WHILE_REVERSING: 'Pagado con un reverso en curso',
  PARTIAL_FUNDS: 'Abono sin venta',
  SALE_ALREADY_PAID: 'La venta ya se había pagado',
  SETTLE_FAILED: 'Dinero recibido sin venta registrada',
  ENVIRONMENT_MISMATCH: 'Cobro de otro ambiente',
  OVERPAYMENT: 'Llegó más dinero del que se cobró',
  PARTIAL_REJECTED: 'Abono no aceptado, por devolver',
  PARTIAL_STALE: 'Abono sin terminar de pagar'
}

/** El dinero está completo y la venta no: es lo primero que hay que resolver. */
export const needsSale = (checkout: WalletCheckout): boolean => checkout.status === 'OPEN' && checkout.outstandingMinor === '0'
/** Terminó, pero sigue en la lista porque llegó dinero que hay que devolver. */
export const isClosed = (checkout: WalletCheckout): boolean => checkout.status === 'COMPLETED' || checkout.status === 'CANCELLED'
export const checkoutTag = (checkout: WalletCheckout): { label: string, tone: StatusTone } => {
  if (needsSale(checkout)) {return { label: 'Venta sin registrar', tone: 'failed' }}
  switch (checkout.status) {
    case 'COMPLETED': return { label: 'Venta registrada', tone: 'success' }
    case 'CANCELLED': return { label: 'Cobro cerrado', tone: 'expired' }
    case 'REVIEW': return { label: 'Por revisar', tone: 'review' }
    default: return { label: 'Abierto', tone: 'pending' }
  }
}
/** Intentos cuyo dinero se puede pedir de vuelta a Nequi; el de un QR fijo se devuelve desde la app del comercio. Uno confirmado, solo si el cobro se soltó sin venta. */
export const reversible = (checkout: WalletCheckout) => checkout.mode === 'MANUAL' ? [] : checkout.attempts.filter(({ status }) =>
  ['REVERSAL_REQUIRED', 'REVERSING', 'REVIEW'].includes(status) || (status === 'APPROVED' && checkout.status === 'REVIEW' && checkout.saleId === null))
