import { formatExactMoney, type StatusTone } from 'pkg-components'

/**
 * Formats the exact decimal strings sent by the backend ("-12345.60") with the
 * store number format and currency ("−$ 12.345,60" / "−$12,345.60").
 * It works on the text, never through floating point.
 */
export function formatMoney (value: string | null | undefined): string {
  if (value == null || value === '') {return '—'}
  return formatExactMoney(value, { hideZeroCents: true })
}

/** True when an exact decimal string is zero. */
export const isZero = (value: string | null | undefined): boolean => !value || /^-?0+(\.0+)?$/.test(value)

/** Todos los orígenes que hoy contabiliza el backend (sourceType de journal_entries). */
export const SOURCE_LABEL: Record<string, string> = {
  SALE_PAYMENT: 'Venta',
  SALE_COST: 'Costo de venta',
  REFUND_PAYMENT: 'Devolución',
  REFUND_COST: 'Costo de devolución',
  PENDING_SALE_LINE: 'Venta pendiente',
  TABLE_SESSION_ITEM: 'Consumo en mesa',
  CASH_MOVEMENT: 'Movimiento de caja',
  CASH_OPENING: 'Apertura de caja',
  CASH_CLOSING_VARIANCE: 'Diferencia al cierre',
  INVENTORY_VALUATION: 'Valoración de inventario',
  ADJUSTMENT: 'Ajuste de inventario',
  PURCHASE_RECEIPT: 'Recepción de mercancía',
  PURCHASE_RETURN: 'Devolución a proveedor',
  SUPPLIER_INVOICE: 'Factura de proveedor',
  SUPPLIER_CREDIT_NOTE: 'Nota crédito de proveedor',
  SUPPLIER_PAYMENT: 'Pago a proveedor',
  ADVANCE_APPLICATION: 'Aplicación de anticipo',
  EXPENSE_DOCUMENT: 'Gasto',
  EXPENSE_PAYMENT: 'Pago de gasto',
  SALE_CORRECTION: 'Corrección de medio de pago',
  REVERSAL: 'Reversión'
}

export const sourceLabel = (sourceType: string): string => SOURCE_LABEL[sourceType] ?? sourceType

/** "2026-12-18" → fecha local sin desfase de zona horaria; null si no es una fecha de calendario. */
export const calendarDay = (value: string | null | undefined): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) {return null}
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

export const toCalendarDay = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export const ACCOUNT_TYPE_LABEL: Record<string, string> = {
  ASSET: 'Activo',
  LIABILITY: 'Pasivo',
  EQUITY: 'Patrimonio',
  INCOME: 'Ingreso',
  COST: 'Costo',
  EXPENSE: 'Gasto'
}

/** What each business concept means, in the words a store owner uses. */
export const CONCEPT_LABEL: Record<string, string> = {
  COLLECTION_CASH: 'Cobros en efectivo',
  COLLECTION_CARD: 'Cobros con tarjeta',
  COLLECTION_BANK_TRANSFER: 'Cobros por transferencia',
  COLLECTION_DIGITAL_WALLET: 'Cobros con billetera digital',
  COLLECTION_OTHER: 'Otros medios de cobro',
  CASH_SAFE: 'Traslados a caja fuerte',
  CASH_IN_TRANSIT: 'Entradas y retiros de efectivo',
  SALES_REVENUE: 'Ventas',
  SALES_RETURNS: 'Devoluciones',
  DELIVERY_REVENUE: 'Domicilios propios',
  TIPS_PAYABLE: 'Propinas',
  THIRD_PARTY_PAYABLE: 'Domicilios de terceros',
  UNCLASSIFIED_CHARGES: 'Cargos sin clasificar',
  ACCOUNTS_PAYABLE: 'Pagos a proveedores',
  INVENTORY: 'Inventario',
  COST_OF_SALES: 'Costo de ventas',
  OPERATING_EXPENSES: 'Gastos',
  SUPPLIER_ADVANCES: 'Anticipos a proveedores',
  CASH_OVER_SHORT: 'Faltantes de caja',
  CASH_SURPLUS: 'Sobrantes de caja',
  CASH_ROUNDING: 'Redondeo de efectivo',
  TAX_RECEIVABLE_VAT: 'IVA descontable en compras',
  GOODS_RECEIVED_NOT_INVOICED: 'Recepciones por facturar',
  WITHHOLDING_INCOME_PAYABLE: 'Retención en la fuente por pagar',
  WITHHOLDING_VAT_PAYABLE: 'ReteIVA por pagar',
  WITHHOLDING_ICA_PAYABLE: 'ReteICA por pagar',
  BANK_ACCOUNT: 'Bancos (pagos a proveedores)',
  FINANCIAL_INCOME: 'Ingresos financieros',
  INVENTORY_LOSSES: 'Mermas y vencidos',
  INVENTORY_SURPLUS: 'Sobrantes de inventario',
  INVENTORY_OPENING: 'Apertura de inventario',
  PRODUCTION_TRANSFER: 'Costo trasladado a productos preparados'
}

/** First and last day of the current month, as YYYY-MM-DD in local time. */
export function currentMonth (): { from: string, to: string } {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const prefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return { from: `${prefix}-01`, to: `${prefix}-${pad(last)}` }
}

const ZERO = BigInt(0)
const HUNDRED = BigInt(100)

/** "1234.5" → 123450 (centavos). Lanza si no es un decimal exacto de hasta dos cifras. */
const toMinor = (value: string): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) {throw new Error(`Monto inválido: ${value}`)}
  const minor = BigInt(match[2]) * HUNDRED + BigInt((match[3] ?? '').padEnd(2, '0'))
  return match[1] === '-' ? -minor : minor
}

/** a − b sobre el texto exacto (sin coma flotante), como decimal con dos cifras. null si algún monto no es exacto. */
export const subtractExact = (a: string, b: string): string | null => {
  try {
    const diff = toMinor(a) - toMinor(b)
    const abs = diff < ZERO ? -diff : diff
    return `${diff < ZERO ? '-' : ''}${abs / HUNDRED}.${String(abs % HUNDRED).padStart(2, '0')}`
  } catch {
    return null
  }
}

/** Un asiento revertido sigue en el diario; su reversión es otro asiento. */
export const entryStatus = (entry: { reversedBy?: string | null, reversalOf?: string | null }): { label: string, tone: StatusTone } => entry.reversedBy
  ? { label: 'Revertido', tone: 'expired' }
  : entry.reversalOf
    ? { label: 'Reversión', tone: 'review' }
    : { label: 'Contabilizado', tone: 'success' }

/**
 * Props de CounterAnimation (pkg-components) para importes: siempre dos decimales (es-CO, «$ 1.000,00»), así un total
 * contable nunca aparece redondeado y tarjetas vecinas se leen con la misma precisión. La dirección es la del cambio
 * real (auto). El texto accesible lleva el decimal exacto del backend; null → «—», nunca un cero inventado.
 */
export const moneyCounter = (amount: string | null) => {
  const digits = 2
  return {
    animated: true,
    animation: 'reel' as const,
    ariaValueText: amount === null ? 'Sin importe' : formatMoney(amount),
    duration: 900,
    formatStyle: 'currency' as const,
    invalidValue: '—',
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    number: amount === null ? Number.NaN : Number(amount),
    size: '24px',
    stagger: 45,
    tone: 'neutral' as const
  }
}
