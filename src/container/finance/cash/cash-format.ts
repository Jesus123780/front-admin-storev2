import type {
 CashRegister, CashSession, FinancialKind 
} from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

/** Centésimas (`"15000000"`) al decimal que esperan los campos de dinero (`"150000.00"`). */
export const minorToDecimal = (minor: string | null | undefined): string => {
  if (minor === null || minor === undefined) {return ''}
  const padded = minor.padStart(3, '0')
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`
}

const DECIMAL = /^\d{1,14}(?:\.\d{1,2})?$/

/** Decimal del formulario a centésimas exactas. `null` si no es un importe válido (negativo, vacío, más de dos decimales…). */
export const decimalToMinor = (value: string): bigint | null => {
  const clean = value.trim()
  if (!DECIMAL.test(clean)) {return null}
  const [whole, fraction = ''] = clean.split('.')
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))
}

export const KIND: Record<FinancialKind, { label: string, icon: string, hint: string }> = {
  CASH: { label: 'Efectivo', icon: 'IconBanknote', hint: 'Billetes y monedas que entran al cajón.' },
  BANK_TRANSFER: { label: 'Transferencia', icon: 'IconTransfer', hint: 'Llega a una cuenta bancaria.' },
  CARD: { label: 'Tarjeta', icon: 'IconCreditCard', hint: 'La paga el datáfono o la pasarela.' },
  DIGITAL_WALLET: { label: 'Billetera digital', icon: 'IconPhone', hint: 'Queda en una cuenta digital.' },
  OTHER: { label: 'Otro', icon: 'IconWallet', hint: 'Otro medio que no entra al cajón.' },
  UNKNOWN: { label: 'Sin clasificar', icon: 'IconQuestion', hint: 'Indica su tipo para poder usarlo.' }
}

export const SESSION_STATUS: Record<CashSession['status'], { label: string, tone: StatusTone }> = {
  OPEN: { label: 'Abierta', tone: 'progress' },
  CLOSING: { label: 'En cierre', tone: 'review' },
  PENDING_APPROVAL: { label: 'Pendiente de aprobación', tone: 'pending' },
  CLOSED: { label: 'Cerrada', tone: 'expired' }
}

/** Turno de una caja física. Es independiente de que la caja esté activa en Configuración. */
export const AVAILABILITY: Record<NonNullable<CashRegister['availability']>, { label: string, tone: StatusTone }> = {
  AVAILABLE: { label: 'Libre', tone: 'success' },
  OWN_SHIFT: { label: 'Tu turno', tone: 'progress' },
  OCCUPIED: { label: 'Ocupada', tone: 'pending' }
}

/** R7.02: conceptos permitidos para un pago a proveedor (back: SUPPLIER_PAYMENT_CONCEPTS). */
export const SUPPLIER_PAYMENT_CLASS: Record<string, string> = {
  OPERATING_EXPENSES: 'Gasto (5195 Gastos operativos)',
  SUPPLIER_ADVANCES: 'Anticipo a proveedor (1330)'
}

export const MOVEMENT_NAME: Record<string, string> = {
  MANUAL_IN: 'Entrada adicional',
  MANUAL_OUT: 'Retiro',
  EXPENSE: 'Gasto menor',
  SUPPLIER_PAYMENT: 'Pago a proveedor',
  TIP_PAYOUT: 'Pago de propinas',
  CASH_DROP: 'Traslado a custodia',
  DELIVERY_PAYOUT: 'Liquidación de domiciliario',
  SALE_CASH: 'Cobro de venta',
  CLOSING_TRANSFER: 'Traslado al cierre',
  REVERSAL: 'Contramovimiento'
}

/** Movimientos que registra una persona desde esta pantalla, en el orden en que se ofrecen. */
export const MANUAL_MOVEMENTS = ['MANUAL_IN', 'MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'TIP_PAYOUT', 'CASH_DROP', 'DELIVERY_PAYOUT'] as const

const COUNT_PHASE: Record<string, string> = { OPENING: 'Apertura', INTERMEDIATE: 'Arqueo intermedio', CLOSING: 'Arqueo de cierre' }
export const countPhaseName = (phase: string): string => COUNT_PHASE[phase] ?? phase

const RECONCILIATION_ISSUE: Record<string, string> = {
  BALANCE_DRIFT: 'El saldo guardado no coincide con la suma de los movimientos.',
  SEQUENCE_GAP: 'Falta o sobra un movimiento en la secuencia del turno.',
  COUNT_MISMATCH: 'El arqueo de cierre no coincide con el corte de movimientos.',
  COUNT_MISSING: 'Falta el arqueo de cierre.',
  CASH_MOVEMENT_COUNT: 'Un cobro en efectivo no tiene su movimiento de caja, o tiene más de uno.',
  CASH_MOVEMENT_MISMATCH: 'Un movimiento de caja no coincide con el cobro que lo originó.',
  CHANGE_MISMATCH: 'El cambio entregado en un cobro no cuadra.',
  DUPLICATE_PAYMENT: 'Hay un cobro repetido.',
  NON_CASH_POSTED: 'Un cobro electrónico aparece como efectivo en la caja.',
  ORPHAN_PAYMENT_MOVEMENT: 'Hay un movimiento de cobro sin su pago.',
  PAYMENT_ARITHMETIC: 'Los importes de un cobro no suman.',
  REFUND_ORPHAN: 'Hay una devolución sin su cobro original.'
}
/** Un código sin texto propio se muestra tal cual: es preferible a ocultar una incidencia. */
export const reconciliationIssue = (code: string): string => RECONCILIATION_ISSUE[code] ?? `Revisar: ${code}`

const PAYMENT_POSTING: Record<string, string> = {
  MATCHED: 'coincide con los movimientos de caja',
  MISMATCH: 'no coincide con los movimientos de caja',
  UNVERIFIABLE: 'no se puede verificar',
  NOT_APPLICABLE: 'no aplica en este turno'
}
export const paymentPostingName = (code: string): string => PAYMENT_POSTING[code] ?? code

const CLOSE_NOTE: Array<[string, string]> = [
  ['[CIERRE POR EL PROPIETARIO] ', 'El propietario tomó el cierre'],
  ['[OPERADOR ÚNICO] ', 'Diferencia aprobada'],
  ['[SUPERVISOR] ', 'Diferencia aprobada'],
  ['[CIERRE] ', 'Nota del cierre']
]
/** El servidor guarda las notas del turno en un solo texto, cada una con su marca: aquí se separan para leerlas. */
export const closeNotes = (reason: string | null): Array<{ label: string, text: string }> =>
  (reason ?? '').split(' | ').filter(part => part.trim() !== '').map(part => {
    const known = CLOSE_NOTE.find(([mark]) => part.startsWith(mark))
    return known ? { label: known[1], text: part.slice(known[0].length) } : { label: 'Nota', text: part }
  })

/** Excedente que se traslada al dejar una base. `null` si la base supera lo contado o no se arma con monedas. */
export const closingTransfer = (retained: string, session: Pick<CashSession, 'countAtCloseMinor' | 'roundingUnitMinor'>): string | null => {
  const keep = decimalToMinor(retained)
  if (keep === null || session.countAtCloseMinor === null) {return null}
  const counted = BigInt(session.countAtCloseMinor)
  if (keep > counted || keep % BigInt(session.roundingUnitMinor) !== BigInt(0)) {return null}
  return (counted - keep).toString()
}

/** Base que se propone dejar: la sugerida de la caja, sin superar lo contado y en monedas que existan. */
export const suggestedRetained = (countedMinor: string, defaultFloatMinor: string, roundingUnitMinor: string): string => {
  const counted = BigInt(countedMinor), suggested = BigInt(defaultFloatMinor), unit = BigInt(roundingUnitMinor)
  const keep = suggested < counted ? suggested : counted
  return minorToDecimal((keep - keep % unit).toString())
}
