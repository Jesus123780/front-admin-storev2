import type { OrderBoardColumnRule } from 'npm-pkg-hook'
import { LateralModal } from 'pkg-components'
import React from 'react'

import { useModalLayer } from '@/container/orders/create/modalLayers'
import { OrderNoticesSection } from '@/container/orders/notifications'
import type { OrderDetailsState } from '@/container/orders/types'
import OrderDetail from '@/container/orders/view/components/ViewOrder'

import { financeOf } from '../../model/orderBoard'
import { OrderHistorySheet } from '../OrderHistorySheet'
import styles from './styles.module.css'

/** Primera capa de useModalLayer: por encima del fondo del panel. También al cerrarse, cuando ya soltó la suya. */
const PANEL_LAYER = 'calc(var(--z-index-high, 999999999) + 1)'

interface IModalOrder {
  state: OrderDetailsState
  columns: readonly OrderBoardColumnRule[]
  /** Board column of the order as the board shows it (the detail query does not carry it). */
  columnId?: string | null
  onClose: () => void
  onRetry: () => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  downloading?: boolean
  /** Status-movement history on top of the detail (card menu "Historial de estados" or header button). */
  historyOpen?: boolean
  onHistoryOpenChange?: (open: boolean) => void
}

/**
 * Master–detail: the order opens in a side panel (full screen on small viewports)
 * without leaving the board. Board position and financial state come from the same
 * model as the cards; the board history slides up over it.
 */
export const ModalOrder: React.FC<IModalOrder> = ({
  state, columns, columnId, onClose, onRetry, onPrint, onPdf, downloading = false, historyOpen = false, onHistoryOpenChange
}) => {
  const order = state.order
  const code = order?.pCodeRef ?? state.code
  const resolvedColumnId = columnId ?? order?.boardColumnId ?? null
  const column = resolvedColumnId ? columns.find(c => c.id === resolvedColumnId) : undefined
  // The money reading follows the freshly loaded detail: the board may still hold the previous column.
  const finance = order ? financeOf({ ...order, boardColumnId: order.boardColumnId ?? resolvedColumnId }) : null
  // En la pila de modales: lo que se abre desde el detalle (comprobante, aviso, historial) queda encima.
  const layer = useModalLayer(Boolean(state.open))

  return (
    <>
      <LateralModal
        open={Boolean(state.open)}
        handleClose={onClose}
        direction="right"
        duration={300}
        style={{
          zIndex: layer ?? PANEL_LAYER,
          top: 0,
          right: 0,
          width: 'min(100vw, 640px)',
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <div className={styles.toolbar}>
          <div className={styles.position}>
            {column && <span className={styles.column}><i aria-hidden="true" style={{ background: column.backgroundColor ?? 'var(--color-neutral-gray-silver)' }} />{column.title}</span>}
            {finance?.label && <span className={styles.flag} data-tone={finance.tone}>{finance.label}</span>}
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => onHistoryOpenChange?.(true)} disabled={!order} aria-haspopup="dialog" aria-expanded={historyOpen}>Historial</button>
            <button type="button" onClick={() => onPrint(code)} disabled={!order}>Imprimir</button>
            <button type="button" onClick={() => onPdf(code)} disabled={!order || downloading}>{downloading ? 'Generando…' : 'PDF'}</button>
            <button type="button" onClick={onClose} aria-label="Cerrar detalle">Cerrar</button>
          </div>
        </div>

        {state.error
          ? (
            <div className={styles.error} role="alert">
              <p>{state.error}</p>
              <button type="button" onClick={onRetry}>Reintentar</button>
            </div>
            )
          : (
            <div className={styles.body}>
              <OrderDetail
                key={code || '__empty__'}
                loading={state.loading}
                order={order as never}
                modalView
                handlePrint={() => onPrint(code)}
              />
              {order && (
                <div className={styles.notices}><OrderNoticesSection key={code} code={code} /></div>
              )}
            </div>
            )}
      </LateralModal>
      {/* Espera al pedido: sube cuando el detalle ya está a la vista. */}
      <OrderHistorySheet code={code} open={state.open && historyOpen && Boolean(order)} onClose={() => onHistoryOpenChange?.(false)} />
    </>
  )
}
