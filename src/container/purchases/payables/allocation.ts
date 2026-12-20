import { parseMoney } from './advance-applications'

/** Factura abierta del proveedor, tal como la entrega el backend (saldo exacto en texto decimal). */
export interface AllocatableInvoice {
  id: string
  dueDate: string
  balance: string
}

/** Abono escrito por factura (texto decimal con punto). Las filas sin valor no se envían. */
export type Allocation = Record<string, string>

const ZERO = BigInt(0)
const HUNDRED = BigInt(100)

/** Centavos → texto decimal con dos cifras (formato que acepta el backend). */
export const fromMinor = (value: bigint): string => {
  const negative = value < ZERO
  const abs = negative ? -value : value
  return `${negative ? '-' : ''}${(abs / HUNDRED).toString()}.${(abs % HUNDRED).toString().padStart(2, '0')}`
}

/** Normaliza lo que escribe el usuario (coma decimal, espacios) sin adivinar separadores de miles. */
export const normalizeAmount = (value: string): string => value.replace(/\s/g, '').replace(',', '.')

/** Porcentaje (0–100, dos decimales) de `part` sobre `total` sin punto flotante en el cálculo base. */
export const shareOf = (part: bigint, total: bigint): number => (total > ZERO ? Number((part * BigInt(10000)) / total) / 100 : 0)

const byDueDate = <T extends AllocatableInvoice>(invoices: readonly T[]): T[] =>
  [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))

export interface AllocationResult {
  /** Valor del pago en centavos; null si falta o es inválido. */
  amountMinor: bigint | null
  appliedMinor: bigint
  /** Lo no asignado: se registra como anticipo del proveedor. */
  advanceMinor: bigint
  /** Error por factura (id → mensaje). */
  rowErrors: Record<string, string>
  /** Error del conjunto (p. ej. lo abonado supera el pago). */
  formError: string | null
  applications: Array<{ invoiceId: string, amount: string }>
  valid: boolean
}

/**
 * Valida la distribución con las mismas reglas del backend: abono ≤ saldo de cada factura, Σ abonos ≤ pago,
 * sin negativos y máximo dos decimales. El anticipo es exactamente el importe no asignado.
 */
export const evaluateAllocation = (amountText: string, allocation: Allocation, invoices: readonly AllocatableInvoice[]): AllocationResult => {
  const trimmed = normalizeAmount(amountText)
  const amountMinor = trimmed ? parseMoney(trimmed) : null
  const rowErrors: Record<string, string> = {}
  const applications: Array<{ invoiceId: string, amount: string }> = []
  let appliedMinor = ZERO
  for (const invoice of invoices) {
    const raw = normalizeAmount(allocation[invoice.id] ?? '')
    if (!raw) {continue}
    const value = parseMoney(raw)
    if (value === null) { rowErrors[invoice.id] = 'Valor inválido: usa números positivos con máximo dos decimales'; continue }
    if (value === ZERO) {continue}
    const balance = parseMoney(invoice.balance) ?? ZERO
    if (value > balance) { rowErrors[invoice.id] = `Supera el saldo de la factura (${fromMinor(balance)})`; continue }
    appliedMinor += value
    applications.push({ invoiceId: invoice.id, amount: fromMinor(value) })
  }
  let formError: string | null = null
  if (trimmed && amountMinor === null) {formError = 'El valor del pago es inválido: usa números positivos con máximo dos decimales'}
  else if (amountMinor !== null && amountMinor <= ZERO) {formError = 'El valor del pago debe ser mayor que cero'}
  else if (amountMinor !== null && appliedMinor > amountMinor) {formError = 'Lo abonado a facturas supera el valor del pago'}
  const advanceMinor = amountMinor !== null && amountMinor > appliedMinor ? amountMinor - appliedMinor : ZERO
  const valid = amountMinor !== null && amountMinor > ZERO && formError === null && Object.keys(rowErrors).length === 0
  return { amountMinor, appliedMinor, advanceMinor, rowErrors, formError, applications, valid }
}

/** Reparte `amountMinor` de la factura que vence primero a la última, sin superar ningún saldo. */
export const distributeByDueDate = (amountMinor: bigint, invoices: readonly AllocatableInvoice[]): Allocation => {
  const result: Allocation = {}
  let remaining = amountMinor
  for (const invoice of byDueDate(invoices)) {
    if (remaining <= ZERO) {break}
    const balance = parseMoney(invoice.balance) ?? ZERO
    const take = balance < remaining ? balance : remaining
    if (take > ZERO) { result[invoice.id] = fromMinor(take); remaining -= take }
  }
  return result
}

/** Saldo completo de todas las facturas: abono = saldo en cada una. */
export const payInFull = (invoices: readonly AllocatableInvoice[]): { allocation: Allocation, totalMinor: bigint } => {
  const allocation: Allocation = {}
  let totalMinor = ZERO
  for (const invoice of invoices) {
    const balance = parseMoney(invoice.balance) ?? ZERO
    if (balance > ZERO) { allocation[invoice.id] = fromMinor(balance); totalMinor += balance }
  }
  return { allocation, totalMinor }
}

/**
 * Al marcar una factura: abona lo que quede sin asignar (hasta su saldo); si no hay valor de pago o ya está todo
 * asignado, propone el saldo completo y la validación avisará si supera el pago.
 */
export const allocateOne = (invoice: AllocatableInvoice, allocation: Allocation, amountText: string, invoices: readonly AllocatableInvoice[]): string => {
  const balance = parseMoney(invoice.balance) ?? ZERO
  const { amountMinor, appliedMinor } = evaluateAllocation(amountText, { ...allocation, [invoice.id]: '' }, invoices)
  if (amountMinor === null || amountMinor <= appliedMinor) {return fromMinor(balance)}
  const free = amountMinor - appliedMinor
  return fromMinor(free < balance ? free : balance)
}
