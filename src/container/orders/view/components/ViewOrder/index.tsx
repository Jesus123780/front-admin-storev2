'use client'

import React from 'react'

import { SaleFiscalSection } from '@/container/fiscal/SaleFiscalSection'
import { SaleOrigins } from '@/container/product/origins/SaleOrigins'

import { CORRECTED_COLUMN_ID } from '../../model/orderBoard'
import type { Order } from '../types/order'
import { OrderActions } from './order-actions'
import OrderClientInfo from './order-client-info'
import { CodeDisplay } from './order-code-display'
import OrderHeader from './order-header'
import OrderItems from './order-items'
import OrderNotes from './order-notes'
import styles from './order-page.module.css'
import OrderPayments from './order-payments'
import { FINANCIAL_HISTORY_ANCHOR, OrderQuickActions } from './order-quick-actions'
import OrderTotals, { type PropsTotals } from './order-totals'
import { OrderVersionNotice, useSaleVersions } from './order-version-notice'
import { FinancialHistory } from './refund-view/FinancialHistory'
import { RefundInventoryDetails, type RefundOrderSummaryView } from './refund-view/OrderRefundView'
import { RefundStatus } from './refund-view/RefundStatus'
import { StatusHistory } from './refund-view/StatusHistory'


export type PropsOrderDetail = {
  /** Puede llegar vacío durante la petición desde GraphQL. */
  order?: Order | null
  loading?: boolean
  modalView?: boolean
  totals?: PropsTotals | null
  handlePrint?: () => void | Promise<void>
}

const OrderDetail: React.FC<PropsOrderDetail> = ({
  order,
  totals,
  loading = false,
  modalView = false,
  handlePrint
}) => {
  const hasOrder = Boolean(order)
  const orderCode = order?.pCodeRef?.trim() ?? ''
  const fullyRefunded = order?.settlement?.state === 'FULLY_REFUNDED'
  // Corregir una venta la devuelve completa por dentro y la registra de nuevo: no es una devolución del cliente.
  const { replacedBy } = useSaleVersions(orderCode, fullyRefunded)
  // La columna ya viene con el pedido: no depende de que la consulta de versiones haya llegado.
  const corrected = order?.boardColumnId === CORRECTED_COLUMN_ID || replacedBy !== null
  const allTotals = totals?.totals ?? order?.totals ?? []

  const refundSummary = (
    order as (
      typeof order & {
        refundSummary?: RefundOrderSummaryView | null
      }
    ) | undefined
  )?.refundSummary

  return (
    <div
      className={styles.container}
      data-modal={modalView ? 'true' : 'false'}
      aria-busy={loading}
    >
      <div className={styles.panel}>
        {!hasOrder ? (
          loading ? (
            <div role="status" aria-live="polite" className={styles.skeletonRoot}>
              <span className={styles.srOnly}>Cargando los detalles de la orden</span>
              <div className={styles.skeletonTitle} />
              <div className={styles.skeletonGrid}>
                <div className={styles.skeletonBlock} />
                <div className={styles.skeletonBlock} />
              </div>
            </div>
          ) : (
            <div className={styles.emptyState} role="status">
              <span className={styles.emptyIcon} aria-hidden="true">▤</span>
              <h2>No hay una orden para mostrar</h2>
              <p>Selecciona una orden para consultar sus productos, pagos y detalles.</p>
            </div>
          )
        ) : (
          <>
            <OrderHeader
              pCodeRef={orderCode}
              status={order?.statusOrder?.name}
              statusOrder={order?.statusOrder}
              settlement={order?.settlement}
              corrected={corrected}
              replacedBy={replacedBy}
              createdAt={order?.createdAt}
              table={order?.table}
              modalView={modalView}
            />

            <OrderVersionNotice key={`version-${orderCode}`} reference={orderCode} fullyRefunded={fullyRefunded} />

            <OrderQuickActions
              pCodeRef={orderCode}
              settlement={order?.settlement}
              corrected={corrected}
              replacedBy={replacedBy}
              clientName={[order?.client?.clientName, order?.client?.clientLastName].filter(Boolean).join(' ') || null}
              clientPhone={order?.client?.clientNumber ? String(order.client.clientNumber) : null}
              handlePrint={handlePrint}
            />

            <RefundStatus key={orderCode || '__no_code__'} summary={refundSummary} corrected={corrected} replacedBy={replacedBy} />
            <div className={styles.content}>
              <div className={styles.left}>
                <OrderClientInfo
                  client={order?.client}
                  store={order?.store}
                  createdAt={order?.createdAt}
                />
                <FinancialHistory saleReference={orderCode} createdAt={order?.createdAt} id={FINANCIAL_HISTORY_ANCHOR} corrected={corrected} />
                {!modalView && <StatusHistory saleReference={orderCode} id='order-status-history' />}
                <OrderItems items={order?.shoppingCarts ?? []} financials={order?.financials} />
                <SaleOrigins saleReference={orderCode} />
                <RefundInventoryDetails
                  summary={refundSummary}
                  corrected={corrected}
                />
                <CodeDisplay pCodeRef={orderCode} />
              </div>

              <aside className={styles.right} aria-label="Resumen y acciones de la orden">
                <OrderTotals
                  key={orderCode || '__no_code__'}
                  totals={allTotals}
                  financials={order?.financials}
                  taxSummary={(order as { taxSummary?: unknown } | null | undefined)?.taxSummary}
                  sale={order}
                />
                <OrderNotes orderCode={orderCode} />
                <OrderPayments paymentMethod={order?.paymentMethod} financials={order?.financials} change={order?.change} cashRounding={order?.cashRounding} reference={order?.pCodeRef} registeredAt={order?.createdAt} />
                <SaleFiscalSection key={`fiscal-${orderCode}`} client={order?.client ? { ...order.client, idStore: order.idStore } : null} reference={orderCode} />
                <OrderActions
                  handlePrint={handlePrint}
                  disabled={loading || !orderCode}
                  requiresReview={Boolean(order?.financials && (!order.financials.valid || !order.financials.breakdownVerified))}
                />
              </aside>
            </div>
          </>
        )}
      </div>
      {loading && hasOrder && (
        <div className={styles.loadingOverlay} role="status" aria-live="polite">
          <span className={styles.spinner} aria-hidden="true" />
          Actualizando orden…
        </div>
      )}
    </div>
  )
}

export default React.memo(OrderDetail)
