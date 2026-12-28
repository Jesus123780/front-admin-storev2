'use client'

import { Icon, Tag } from 'pkg-components'
import React from 'react'

import { formatCOP, minorText } from '../helpers/order-format'
import styles from './OrderRefundView.module.css'

/** Tipos de la proyección refundSummary que devuelve getOneSalesStore. */
export type RefundCommercialStatus =
  | 'NOT_REFUNDED'
  | 'REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'FULLY_REFUNDED'
  | 'REVIEW_REQUIRED'

export interface RefundExtraView {
  catalogId: string
  name: string
  soldQuantity: number
  expectedRestockedQuantity: number
  restockedQuantity: number
  wasRestocked: boolean
  restockVerified: boolean
  currentStock?: number | null
  manageStock?: boolean | null
}

export interface RefundLineView {
  shoppingCartId: string
  soldProductId?: string
  catalogProductId?: string
  productName: string
  soldQuantity: number
  returnedQuantity: number
  reservedQuantity: number
  remainingQuantity: number
  expectedRestockedQuantity: number
  restockedQuantity: number
  wasRestocked: boolean
  restockVerified: boolean
  currentStock?: number | null
  manageStock?: boolean | null
  extras: RefundExtraView[]
}

export interface RefundKardexAmountView {
  key: string
  delta: number
}

export interface RefundKardexAuditView {
  refundId: string
  verified: boolean
  issues: string[]
  expected: RefundKardexAmountView[]
  actual: RefundKardexAmountView[]
}

export interface RefundOrderSummaryView {
  saleId?: string
  saleReference?: string
  commercialStatus: RefundCommercialStatus
  originalGrossMinor?: string | null
  originalMerchandiseMinor: string
  confirmedRefundMinor: string
  pendingRefundMinor: string
  cancelledRefundMinor?: string
  effectiveMerchandiseMinor: string
  confirmedRefundCount?: number
  pendingRefundCount?: number
  cancelledRefundCount?: number
  verified: boolean
  issues: string[]
  kardexVerified: boolean
  stockIssues: string[]
  kardexAudits?: RefundKardexAuditView[]
  lines: RefundLineView[]
}

/** Los campos *Minor son centésimas de COP; no usar Number() para sumar importes. */
export function minorCOP(raw: string | null | undefined): string {
  if (typeof raw !== 'string' || !/^(0|[1-9]\d*)$/.test(raw)) {return '—'}
  // Exacto (bigint) con el formato numérico y la moneda de la tienda.
  return formatCOP(minorText(BigInt(raw)))
}

function isPositiveMinor(raw: string | null | undefined): boolean {
  return typeof raw === 'string' && /^(0|[1-9]\d*)$/.test(raw) && BigInt(raw) > BigInt(0)
}

/** Opcional: desglose financiero detallado, adicional al banner RefundStatus. */
export const RefundFinancialSummary = React.memo(function RefundFinancialSummary({
  summary
}: { summary?: RefundOrderSummaryView | null }) {
  const headingId = React.useId()
  if (!summary || summary.commercialStatus === 'NOT_REFUNDED') {return null}

  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <div className={styles.cardHeading}>
        <div className={styles.headingIcon} aria-hidden="true"><Icon icon="IconWallet" size={20} color="currentColor" /></div>
        <div className={styles.headingCopy}>
          <h2 id={headingId} className={styles.title}>Conciliación de la devolución</h2>
          <p className={styles.subtitle}>Importes de mercancía, sin modificar la venta original.</p>
        </div>
        <Tag
          size="sm"
          rounded="full"
          variant="soft"
          color={summary.verified ? 'success' : 'error'}
          backgroundColor={summary.verified ? 'success' : 'error'}
          textTransform="none"
          label={summary.verified ? 'Conciliado' : 'Revisar'}
        />
      </div>

      <dl className={styles.financialRows}>
        <div className={styles.financialRow}>
          <dt>Mercancía original</dt>
          <dd>{minorCOP(summary.originalMerchandiseMinor)}</dd>
        </div>
        <div className={styles.financialRow}>
          <dt>Reembolso confirmado</dt>
          <dd className={styles.subtraction}>− {minorCOP(summary.confirmedRefundMinor)}</dd>
        </div>
        {isPositiveMinor(summary.pendingRefundMinor) && (
          <div className={styles.financialRow}>
            <dt>Pendiente de confirmación</dt>
            <dd>{minorCOP(summary.pendingRefundMinor)}</dd>
          </div>
        )}
        <div className={`${styles.financialRow} ${styles.financialTotal}`}>
          <dt>Neto después de devoluciones</dt>
          <dd>{minorCOP(summary.effectiveMerchandiseMinor)}</dd>
        </div>
      </dl>

      {!summary.verified && (
        <p className={styles.alert} role="alert">
          <Icon icon="IconWarning" size={17} color="currentColor" />
          Hay diferencias en la evidencia interna de pagos. Revisa la conciliación antes de utilizar este neto como confirmado.
        </p>
      )}
      <p className={styles.finePrint}>
        {/* TODO(TAX-3.6): mostrar la parte de impuesto revertida (proporcional a las unidades) cuando el back la exponga en las devoluciones. */}
        El resumen se limita a mercancía; propinas y entregas no se recalculan.
      </p>
    </section>
  )
})

/** Detalle físico: no genera movimientos de inventario, solo los audita (tabla con filas expandibles). */
export { RefundInventoryDetails } from './inventory/RefundInventoryDetails'
