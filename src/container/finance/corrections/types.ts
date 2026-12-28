export type CorrectionKind = 'PAYMENT' | 'CONTENT'
export type Disposition = 'RESTOCK' | 'DAMAGED' | 'NO_STOCK'
export type Rounding = 'DOWN' | 'UP'
export type ReasonCode = 'WRONG_METHOD' | 'WRONG_PRODUCT' | 'MISSING_DISCOUNT' | 'CUSTOMER_REQUEST' | 'OTHER'

export interface ExtraInput { extraId: string, quantity: number }
export interface CorrectionDraftInput {
  kind: CorrectionKind
  methodId?: string
  kept?: Array<{ lineId: string, quantity: number, free: boolean, extras: ExtraInput[], removed: Disposition }>
  removed?: Array<{ lineId: string, removed: Disposition }>
  added?: Array<{ productId: string, quantity: number, free: boolean, extras: ExtraInput[] }>
  discount?: { type: 'PERCENT' | 'AMOUNT', value: number } | null
  rounding?: Rounding | null
  externalReference?: string | null
}

/** `productId` y `extraId`: de qué producto o complemento habla el aviso, para poder abrirlo. */
export interface Notice { code: string, message: string, productId?: string | null, extraId?: string | null }
export interface QuoteSide {
  methodName: string, paymentKind: string, netMinor: string, taxMinor: string, discountMinor: string, settledMinor: string
  lines: Array<{ name: string, quantity: number, free: boolean, extras: string[], amountMinor: string }>
}
export interface CorrectionQuote {
  kind: CorrectionKind, saleReference: string, soldAt: string, registerName: string, drawerName: string, originalSessionStatus: string, changes: string[]
  settlement: 'ORIGINAL_OPEN' | 'COUNT' | 'CURRENT' | 'NON_CASH'
  before: QuoteSide, after: QuoteSide, differenceMinor: string, cashDeltaMinor: string, customerDeltaMinor: string
  inventory: Array<{ name: string, delta: number }>, profitDeltaMinor: string | null, fiscal: Notice | null
  roundingOptions: { lowerMinor: string, upperMinor: string } | null, warnings: Notice[], blockers: Notice[]
}
export interface CorrectionPreview { hash: string, quote: CorrectionQuote }

export interface SaleCorrection {
  id: string, saleReference: string, kind: CorrectionKind, status: 'REQUESTED' | 'APPROVED' | 'APPLIED' | 'REJECTED', quote: CorrectionQuote, quoteHash: string
  reasonCode: ReasonCode, reason: string, requestedByName: string | null, requestedAt: string, approvedByName: string | null, approvedAt: string | null, approvalExpiresAt: string | null
  rejectedByName: string | null, rejectedAt: string | null, rejectReason: string | null, appliedByName: string | null, appliedAt: string | null, resultReference: string | null, mine: boolean, expired: boolean
}

// `type` y no `interface`: NewSelect exige un registro indexable.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CatalogExtra = { extraId: string, name: string, unitPrice: number }
/** Cómo está hoy en el catálogo. `catalogState`: 1 activo, 0 desactivado o eliminado, -1 archivado; null si ya no existe. */
export interface CatalogStatus { catalogState?: number | null, image?: string | null }
export interface SoldLine extends CatalogStatus { lineId: string, productId: string, name: string, quantity: number, free: boolean, unitPrice: number, reference?: string | null, barcode?: string | null, extras: Array<CatalogExtra & CatalogStatus & { quantity: number }> }
export interface CorrectionSale {
  saleReference: string, soldAt: string, netMinor: string, discountMinor: string, discountType: 'PERCENT' | 'AMOUNT' | null, discountValue: number | null, lines: SoldLine[]
  paymentMethodId: string | null, paymentMethodName: string | null, paymentKind: string | null, settledMinor: string | null
  registerName: string | null, sessionId: string | null, sessionStatus: string | null, sessionMine: boolean
  ownSessions: Array<{ id: string, registerName: string }>
  methods: Array<{ payId: string, name: string, kind: string, icon: string | null, rejection: string | null }>
  open: SaleCorrection | null, versions: SaleCorrection[]
}
