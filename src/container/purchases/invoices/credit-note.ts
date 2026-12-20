import type { SupplierInvoice, SupplierInvoiceLine } from 'npm-pkg-hook'

import { toMinor } from './invoice-format'
import { normalizeDecimal } from './register/invoice-draft'

export interface CreditRow {
  selected: boolean
  kind: 'RETURN' | 'PRICE'
  qty: string
  base: string
}
export type CreditRows = Record<string, CreditRow>
export type CreditHeader = { docNumber: string, issueDate: string, reason: string }

const ZERO = BigInt(0)
const TWO = BigInt(2)

export const initialRows = (lines: SupplierInvoiceLine[]): CreditRows => Object.fromEntries(
  lines.map(line => [line.id, { selected: lines.length === 1, kind: 'RETURN', qty: '', base: '' }])
)

export const creditHeaderErrors = ({ docNumber, issueDate, reason }: CreditHeader, today: string) => {
  const number = docNumber.trim()
  const date = new Date(`${issueDate}T00:00:00Z`)
  const validDate = Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === issueDate
  return {
    docNumber: /^[A-Za-z0-9-]{1,30}$/.test(number) ? '' : 'Usa solo letras, números y guiones.',
    issueDate: validDate && issueDate <= today ? '' : 'Elige una fecha válida hasta hoy.',
    reason: reason.trim() && reason.length <= 300 ? '' : 'Escribe el motivo de la nota.'
  }
}

interface CreditLineInput {
  invoiceLineId: string
  qty: number
  base: string | null
}

/**
 * Replica la vista previa de creditIn del servidor. Redondea el impuesto proporcional
 * por línea, al centavo más cercano con las mitades hacia arriba. El servidor valida
 * las devoluciones previas y las existencias, que no vienen en la consulta de facturas.
 */
export const previewCredit = (invoice: Pick<SupplierInvoice, 'lines' | 'balance'>, rows: CreditRows) => {
  const lines: CreditLineInput[] = []
  const errors: Record<string, { qty?: string, base?: string }> = {}
  let subtotal = ZERO
  let tax = ZERO

  for (const line of invoice.lines) {
    const row = rows[line.id]
    if (!row?.selected) {continue}
    const returning = row.kind === 'RETURN'
    const qty = returning ? Number(row.qty) : 0
    const base = normalizeDecimal(row.base) || null
    const lineBase = toMinor(line.base)
    const lineTax = toMinor(line.tax)
    const unitPrice = toMinor(line.unitPrice)
    if (returning && (!/^\d+$/.test(row.qty) || !Number.isSafeInteger(qty) || qty < 1 || qty > line.qty)) {
      errors[line.id] = { qty: `Indica de 1 a ${line.qty} unidades enteras.` }
      continue
    }
    const amount = base === null && returning && unitPrice !== null ? unitPrice * BigInt(qty) : toMinor(base)
    if (amount === null || amount <= ZERO) {
      errors[line.id] = { base: 'Usa un valor positivo con hasta dos decimales, sin separadores de miles.' }
      continue
    }
    if (lineBase === null || lineTax === null || amount > lineBase) {
      errors[line.id] = { base: 'El valor supera el subtotal facturado del producto.' }
      continue
    }
    subtotal += amount
    tax += (lineTax * amount * TWO + lineBase) / (lineBase * TWO)
    lines.push({ invoiceLineId: line.id, qty, base })
  }
  const balance = toMinor(invoice.balance)
  const complete = lines.length > 0 && Object.keys(errors).length === 0 && balance !== null
  const total = subtotal + tax
  const exceeds = complete && total > balance
  return {
    lines,
    errors,
    valid: complete && !exceeds,
    exceeds,
    summary: complete ? { subtotal, tax, total, remaining: balance - total } : null
  }
}
