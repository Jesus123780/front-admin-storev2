import type {
  ProductImportIssue, ProductImportQuantityMode, ProductImportRow, ProductImportRowState, ProductImportStockMode
} from 'npm-pkg-hook'

import type { Option, Tone } from '../shared'

/** Formas de entrada que el comerciante elige; ADJUST la decide el servidor cuando la cantidad baja las existencias. */
export type EntryMode = Exclude<ProductImportStockMode, 'ADJUST'>

export interface EntryModeInfo {
  value: EntryMode
  icon: string
  title: string
  description: string
  /** Consecuencias reales, en el orden inventario · costo · cuentas por pagar. */
  effects: readonly [string, string, string]
}

export const ENTRY_MODES: readonly EntryModeInfo[] = [
  {
    value: 'NONE',
    icon: 'IconBox',
    title: 'Solo crear productos',
    description: 'Agrega los productos al catálogo sin registrar existencias.',
    effects: ['Las existencias no cambian', 'No se registra costo', 'Sin cuenta por pagar']
  },
  {
    value: 'OPENING',
    icon: 'IconInventory',
    title: 'Registrar inventario inicial',
    description: 'Registra la mercancía que ya tienes disponible en tu negocio.',
    effects: ['Suma las unidades del archivo', 'Valora con el costo del archivo', 'Sin cuenta por pagar']
  },
  {
    value: 'PURCHASE',
    icon: 'IconInvoice',
    title: 'Registrar una compra',
    description: 'Registra los productos adquiridos a un proveedor con su factura.',
    effects: ['Suma las unidades del archivo', 'Usa el costo de la factura', 'Crea la cuenta por pagar']
  }
]

/** Etiquetas cortas para el selector de la fila; las tarjetas usan el título completo. */
const ROW_LABEL: Readonly<Record<EntryMode, string>> = { NONE: 'Solo catálogo', OPENING: 'Inventario inicial', PURCHASE: 'Compra a proveedor' }
export const ENTRY_OPTIONS: Option[] = ENTRY_MODES.map(mode => ({ value: mode.value, label: ROW_LABEL[mode.value] }))
export const entryTitle = (mode: string): string => ENTRY_MODES.find(item => item.value === mode)?.title ?? mode
export const isEntryMode = (value: string): value is EntryMode => value === 'NONE' || value === 'OPENING' || value === 'PURCHASE'

export interface QuantityModeInfo { value: ProductImportQuantityMode, title: string, description: string }
export const QUANTITY_MODES: readonly QuantityModeInfo[] = [
  { value: 'ADD', title: 'Sumar a las existencias', description: 'La cantidad del archivo se suma a lo que ya hay.' },
  { value: 'SET', title: 'Establecer la cantidad final', description: 'La cantidad del archivo es el total que debe quedar.' }
]
export const QUANTITY_OPTIONS: Option[] = QUANTITY_MODES.map(mode => ({ value: mode.value, label: mode.title }))

/** Incidencias de factura de compra: el servidor las deja «por decidir» (DEFERRED_ISSUES) y se resuelven en este paso. */
export const INVOICE_ISSUES: ReadonlySet<string> = new Set(['PURCHASE_DOCUMENT_REQUIRED', 'PURCHASE_DOCUMENT_UNKNOWN', 'PURCHASE_DOCUMENT_SUPPLIER'])
export const needsInvoice = (row: ProductImportRow): boolean => row.issues.some(issue => INVOICE_ISSUES.has(issue.code))

export type RowStatusKey = 'complete' | 'review' | 'pending' | 'invoice' | 'error' | 'skipped'
export interface RowStatus { key: RowStatusKey, label: string, tone: Tone }

const STATUS: Readonly<Record<RowStatusKey, RowStatus>> = {
  complete: { key: 'complete', label: 'Completo', tone: 'success' },
  review: { key: 'review', label: 'Revisar', tone: 'review' },
  pending: { key: 'pending', label: 'Falta información', tone: 'pending' },
  invoice: { key: 'invoice', label: 'Falta factura', tone: 'pending' },
  error: { key: 'error', label: 'Con errores', tone: 'failed' },
  skipped: { key: 'skipped', label: 'No se importa', tone: 'expired' }
}

/** Estado visible de la fila. Solo traduce el estado del servidor; no lo recalcula. */
export const rowStatus = (row: ProductImportRow): RowStatus => {
  if (row.state === 'SKIPPED' || row.action === 'SKIP') {return STATUS.skipped}
  const otherErrors = row.issues.some(issue => issue.level === 'ERROR' && !INVOICE_ISSUES.has(issue.code))
  if (row.state === 'BLOCKED' && otherErrors) {return STATUS.error}
  if ((row.state === 'BLOCKED' || row.state === 'NEEDS_DECISION') && needsInvoice(row)) {return STATUS.invoice}
  if (row.state === 'BLOCKED') {return STATUS.error}
  if (row.state === 'NEEDS_DECISION') {return STATUS.pending}
  return row.issues.length > 0 ? STATUS.review : STATUS.complete
}

/** Un mensaje por incidencia: el servidor puede repetir el mismo texto en varios campos. */
export const uniqueIssues = (issues: readonly ProductImportIssue[], skip: (issue: ProductImportIssue) => boolean = () => false): ProductImportIssue[] => {
  const seen = new Set<string>()
  return issues.filter(issue => {
    if (skip(issue) || seen.has(issue.message)) {return false}
    seen.add(issue.message)
    return true
  })
}

export type StateFilter = 'ALL' | Extract<ProductImportRowState, 'NEEDS_DECISION' | 'BLOCKED'>

/**
 * Suma exacta de importes decimales del servidor («1234.50») en centavos enteros (exactos hasta 2^53).
 * Null si alguno falta o no tiene formato decimal.
 */
export const sumAmounts = (values: ReadonlyArray<string | null | undefined>): string | null => {
  let total = 0
  for (const value of values) {
    if (value === null || value === undefined || !/^-?\d+(\.\d{1,2})?$/.test(value)) {return null}
    const negative = value.startsWith('-')
    const [whole, fraction = ''] = value.replace('-', '').split('.')
    const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
    total += negative ? -minor : minor
  }
  if (!Number.isSafeInteger(total)) {return null}
  const absolute = Math.abs(total)
  return `${total < 0 ? '-' : ''}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`
}
