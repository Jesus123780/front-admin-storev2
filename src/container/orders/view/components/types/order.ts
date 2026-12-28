
// types/order.ts
type Amount = number | string | null

export interface PaymentMethod {
  name?: string | null
  icon?: string | null
  [key: string]: unknown
}

export type SummaryEffect = 'ADD' | 'SUBTRACT' | 'TOTAL' | 'INFO'
export type TotalUnit = 'MONEY' | 'PERCENT'

/** Fila del resumen (SaleSummaryRow) o de los totales antiguos de la venta. */
export interface OrderTotalRow {
  key?: string
  name: string
  value?: Amount
  numericValue?: Amount
  exactValue?: string | null
  unit?: TotalUnit | null
}

export interface SaleCalculatedExtra { id: string, [key: string]: unknown }
export interface SaleCalculatedLine { id: string, extras?: Array<SaleCalculatedExtra | null> | null, [key: string]: unknown }

/** Lo que usa el detalle de la venta de `SaleFinancials` (status_order.gql). */
export interface SaleFinancials {
  source: string
  valid: boolean
  breakdownVerified: boolean
  issues: string[]
  currency?: string
  netTotal?: Amount
  payableTotal?: Amount
  change?: Amount
  tip?: Amount
  delivery?: Amount
  exact?: { netTotal?: string | null, payableTotal?: string | null, change?: string | null, tip?: string | null, delivery?: string | null } | null
  persisted?: { netTotal?: Amount, change?: Amount, tip?: Amount, delivery?: Amount } | null
  summary?: Array<(OrderTotalRow & { key: string, effect: SummaryEffect }) | null> | null
  calculated?: { netTotal?: Amount, exact?: { netTotal?: string | null } | null, lines?: Array<SaleCalculatedLine | null> | null, warnings?: string[] | null } | null
}

export type Product = {
  pId: string
  pName: string
  pCode?: string
  ProPrice: number
  ProQuantity: number
  ProImage?: string
  free: boolean | number
  vat?: number
  __typename?: string
}

export type ShoppingCart = {
  shoppingCartId: string
  pId: string
  priceProduct: number
  cantProducts: number
  products: Product
  createdAt?: string
  __typename?: string
}

export type Client = {
  cliId: string
  clientName: string
  clientLastName?: string
  ClientAddress?: string | null
  clientNumber?: string
  __typename?: string
  ccClient?: string | null
}

export type Store = {
  createdAt?: string
  description?: string
  emailStore?: string | null
  __typename?: string
}

export type Order = {
  idStore?: string | null
  /** Table snapshot of the sale (name/section when it was registered). */
  table?: { tableId: string, tableName?: string | null, section?: string | null } | null
  change: unknown
  channel: unknown
  /** Redondeo de efectivo del cobro (getOneSalesStore.cashRounding); montos en unidades menores. */
  cashRounding?: SaleCashRounding | null

  pCodeRef: string | null
  totalProductsPrice: number | null
  createdAt?: string | null
  store: Store
  client: Client
  shoppingCarts: ShoppingCart[]
  totals?: OrderTotalRow[]
  discount?: number
  __typename?: string
  statusOrder: { name: string, backgroundColor: string, color: string }
  financials?: SaleFinancials | null
  settlement?: import('npm-pkg-hook').SaleSettlement | null
  /** Board column decided by the backend; CORRECTED = replaced by a correction. */
  boardColumnId?: string | null
  paymentMethod: PaymentMethod
}

export type ResponseSalesStore = {
  message: string
  errors: unknown
  data: Order
  __typename?: string
}

/** Redondeo de efectivo: la venta no cambia; se cobra menos efectivo y la diferencia va a la cuenta 5395. */
export interface SaleCashRounding {
  applied: boolean
  saleTotalMinor: string
  collectedMinor: string
  roundingMinor: string
  message?: string | null
}
