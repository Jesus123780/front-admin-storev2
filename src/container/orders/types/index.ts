/** Visual types: intentionally decoupled from GraphQL's optional / nullable fields. */
export interface OrderStatusType {
  idStatus: string
  name: string
  description?: string | null
  color: string
  backgroundColor: string
  priority: number
  state: number
}

export interface OrderProduct {
  shoppingCartId?: string
  cantProducts?: number | null
  priceProduct?: number | null
  comments?: string | null
  products?: {
    pName?: string | null
    ProPrice?: number | null
  } | null
}

export interface OrderClient {
  clientName?: string | null
  clientLastName?: string | null
  clientNumber?: string | null
}

export interface OrderPayment {
  name?: string | null
  icon?: string | null
}

export interface OrderRefund {
  commercialStatus?: string | null
  confirmedRefundCount?: number | null
  pendingRefundCount?: number | null
  verified?: boolean | null
}

export interface OrderFinancials {
  currency?: string | null
  payableTotal?: number | null
  valid?: boolean | null
  source?: string | null
  issues?: string[] | null
  summary?: Array<{ key?: string; name?: string; value?: number; effect?: string; unit?: string }> | null
}

export interface OrderRecord {
  pCodeRef: string
  /** Table of the sale as it was when it was registered (null: takeaway/delivery/counter). */
  table?: { tableId: string, tableName?: string | null, section?: string | null } | null
  createdAt?: string | null
  updatedAt?: string | null
  status?: string | number | null
  statusOrder?: Partial<OrderStatusType> | string | null
  totalProductsPrice?: number | null
  netTotal?: number | null
  valueDelivery?: number | null
  /** Payment method id (name resolved from the financial catalog). */
  payId?: string | null
  discountAmount?: number | null
  /** Operational position (status id) chosen on the board; null = the financial status itself. */
  boardStatusId?: string | null
  /** Estado financiero de la venta. */
  idStatus?: string | null
  idStore?: string | null
  /** Units sold (sum of line quantities), resolved by the backend in the same batch as `settlement`. */
  itemsCount?: number | null
  tip?: number | null
  paymentMethod?: OrderPayment | null
  client?: OrderClient | null
  shoppingCarts?: OrderProduct[] | null
  financials?: OrderFinancials | null
  refundSummary?: OrderRefund | null
  /** Financial state derived on the server (StoreOrders.settlement). */
  settlement?: import('npm-pkg-hook').SaleSettlement | null
  /** Board column decided by the backend (status id or a derived column such as REFUNDED). */
  boardColumnId?: string | null
  store?: { description?: string | null } | null
  totals?: Array<{ key?: string; name?: string; value?: string; numericValue?: number }> | null
}

export interface DateRangeValue {
  fromDate: Date
  toDate: Date
}
export type OrdersLayout = 'list' | 'columns'
/** manual: the position people gave each card on the board (unplaced cards by date, newest first). */
export type OrdersSort = 'manual' | 'newest' | 'oldest' | 'amount-desc' | 'amount-asc'
export type OrdersPreset = 'today' | 'yesterday' | '7days' | '30days' | 'custom'

export interface OrderDetailsState {
  open: boolean
  code: string
  loading: boolean
  error: string | null
  order: OrderRecord | null
}
