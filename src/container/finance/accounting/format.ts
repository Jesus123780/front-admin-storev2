import { formatExactMoney } from 'pkg-components'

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
  INVENTORY_OPENING: 'Apertura de inventario'
}

/** First and last day of the current month, as YYYY-MM-DD in local time. */
export function currentMonth (): { from: string, to: string } {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const prefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return { from: `${prefix}-01`, to: `${prefix}-${pad(last)}` }
}
