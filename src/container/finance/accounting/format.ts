/**
 * Formats the exact decimal strings sent by the backend ("-12345.60") as COP
 * ("−$12.345,60"). It works on the text, never through floating point.
 */
export function formatMoney (value: string | null | undefined): string {
  if (value == null || value === '') return '—'
  const negative = value.startsWith('-')
  const [units = '0', cents = '00'] = value.replace('-', '').split('.')
  const grouped = units.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const decimals = cents === '00' ? '' : `,${cents.padEnd(2, '0')}`
  return `${negative ? '−' : ''}$${grouped}${decimals}`
}

/** True when an exact decimal string is zero. */
export const isZero = (value: string | null | undefined): boolean => !value || /^-?0+(\.0+)?$/.test(value)

export const SOURCE_LABEL: Record<string, string> = {
  SALE_PAYMENT: 'Venta',
  REFUND_PAYMENT: 'Devolución',
  CASH_MOVEMENT: 'Movimiento de caja',
  CASH_OPENING: 'Apertura de caja',
  CASH_CLOSING_VARIANCE: 'Diferencia al cierre',
  REVERSAL: 'Reversión'
}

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
  OPERATING_EXPENSES: 'Gastos',
  CASH_OVER_SHORT: 'Faltantes y sobrantes',
  CASH_ROUNDING: 'Redondeo de efectivo'
}

/** First and last day of the current month, as YYYY-MM-DD in local time. */
export function currentMonth (): { from: string, to: string } {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const prefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return { from: `${prefix}-01`, to: `${prefix}-${pad(last)}` }
}
