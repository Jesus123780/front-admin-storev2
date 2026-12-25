import type { OrderBoardColumnRule } from 'npm-pkg-hook'
import { getGlobalStyle, LateralModal } from 'pkg-components'
import React, { useEffect, useRef } from 'react'

import { OrderNoticesSection } from '@/container/orders/notifications'
import type { OrderDetailsState } from '@/container/orders/types'
import OrderDetail from '@/container/orders/view/components/ViewOrder'

import { financeOf } from '../../model/orderBoard'
import { OrderBoardHistory } from '../OrderBoardHistory'
import styles from './styles.module.css'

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
  /** Status-movement history expanded (card menu "Historial de estados" or header button). */
  historyOpen?: boolean
  /** Changes on every explicit request to see the history: the panel scrolls to it once per change. */
  historyRequest?: number
  onHistoryOpenChange?: (open: boolean) => void
}

/**
 * Master–detail: the order opens in a side panel (full screen on small viewports)
 * without leaving the board. Board position and financial state come from the same
 * model as the cards; the board history lives here, collapsed by default.
 */
export const ModalOrder: React.FC<IModalOrder> = ({
  state, columns, columnId, onClose, onRetry, onPrint, onPdf, downloading = false, historyOpen = false, historyRequest = 0, onHistoryOpenChange
}) => {
  const historyRef = useRef<HTMLElement | null>(null)
  const order = state.order
  const code = order?.pCodeRef ?? state.code
  const resolvedColumnId = columnId ?? order?.boardColumnId ?? null
  const column = resolvedColumnId ? columns.find(c => c.id === resolvedColumnId) : undefined
  const finance = order ? financeOf(order) : null

  // Bring the history into view once per request (it lives below the detail), waiting for the
  // order if it is still loading; refetches of the same order must not scroll while the user reads.
  const lastRequest = useRef(0)
  const pendingScroll = useRef(false)
  useEffect(() => {
    if (historyRequest !== lastRequest.current) {
      lastRequest.current = historyRequest
      pendingScroll.current = true
    }
    if (!historyOpen) { pendingScroll.current = false }
    if (pendingScroll.current && order) {
      pendingScroll.current = false
      historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [historyOpen, historyRequest, order])

  return (
    <LateralModal
      open={Boolean(state.open)}
      handleClose={onClose}
      direction="right"
      duration={300}
      style={{
        zIndex: getGlobalStyle('--z-index-modal'),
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
          <button type="button" onClick={() => onHistoryOpenChange?.(!historyOpen)} disabled={!order} aria-pressed={historyOpen}>Historial</button>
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
            {order && (
              <section ref={historyRef} className={styles.history} aria-label="Movimientos en el tablero">
                <OrderBoardHistory
                  key={code}
                  pCodeRef={code}
                  active={state.open}
                  expanded={historyOpen}
                  onExpandedChange={onHistoryOpenChange}
                />
              </section>
            )}
          </div>
          )}
    </LateralModal>
  )
}
