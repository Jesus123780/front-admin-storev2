'use client'

import {
  Icon, Section, StatusTag, TableCell, type TableTitleColumn, Tooltip
} from 'pkg-components'
import React from 'react'

import { UnitIdentity } from '@/components/UnitIdentity'

import type { RefundLineView } from '../OrderRefundView'
import { InventoryAuditDetail } from './InventoryAuditDetail'
import { lineStatus, STATUS_VIEW } from './inventoryStatus'
import styles from './RefundInventory.module.css'

export type ColumnKey = 'product' | 'sold' | 'returned' | 'remaining' | 'status' | 'toggle'

const CLOSE_MS = 220

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Props = {
  line: RefundLineView
  rowIndex: number
  titles: TableTitleColumn[]
  kardexVerified: boolean
  corrected?: boolean
  open: boolean
  onToggle: (id: string) => void
}

/**
 * Fila maestra (Section de la Table) y su detalle. El detalle se monta al abrir y se desmonta
 * al terminar la animación de cierre. Memoizada: abrir una fila no vuelve a pintar las demás.
 */
export const InventoryRow = React.memo(function InventoryRow({
  line, rowIndex, titles, kardexVerified, corrected = false, open, onToggle
}: Props) {
  const detailId = React.useId()
  const nameRef = React.useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = React.useState(false)
  const [present, setPresent] = React.useState(open)
  const [expanded, setExpanded] = React.useState(open)
  const status = lineStatus(line, kardexVerified)
  const view = STATUS_VIEW[status]
  const keys = titles.map(title => title.key as ColumnKey)
  const toggle = () => { onToggle(line.shoppingCartId) }

  // Apertura en dos pasos (montar, luego expandir) para que la altura se anime desde 0.
  React.useEffect(() => {
    if (open) {
      setPresent(true)
      const frame = window.requestAnimationFrame(() => { setExpanded(true) })
      return () => { window.cancelAnimationFrame(frame) }
    }
    setExpanded(false)
    if (prefersReducedMotion()) { setPresent(false); return }
    const timer = window.setTimeout(() => { setPresent(false) }, CLOSE_MS)
    return () => { window.clearTimeout(timer) }
  }, [open])

  React.useLayoutEffect(() => {
    const node = nameRef.current
    if (node) { setTruncated(node.scrollWidth > node.clientWidth + 1) }
  }, [titles])

  const name = <span ref={nameRef} className={styles.productName}>{line.productName}</span>

  // La miniatura solo cabe cuando la tabla muestra todas sus columnas.
  const full = keys.includes('sold')
  const identity = (
    <span className={styles.productCell}>
      {truncated ? <Tooltip portal position="top" text={line.productName}>{name}</Tooltip> : name}
      {!keys.includes('returned') && (
        <span className={styles.productMeta}>{line.returnedQuantity} de {line.soldQuantity} {corrected ? 'revertidas' : 'devueltas'}</span>
      )}
    </span>
  )

  const cell = (key: ColumnKey, col: number) => {
    switch (key) {
      case 'product':
        return (
          <TableCell key={key} col={col} row={rowIndex}>
            {full ? <UnitIdentity name={line.productName} unitId={line.catalogProductId}>{identity}</UnitIdentity> : identity}
          </TableCell>
        )
      case 'sold':
        return <TableCell key={key} col={col} row={rowIndex}><span className={styles.numCell}>{line.soldQuantity}</span></TableCell>
      case 'returned':
        return (
          <TableCell key={key} col={col} row={rowIndex}>
            <span className={styles.numCell}>
              {line.returnedQuantity}
              {line.reservedQuantity > 0 && (
                <span className={styles.pendingPill} title="Unidades con devolución pendiente de confirmar">+{line.reservedQuantity}</span>
              )}
            </span>
          </TableCell>
        )
      case 'remaining':
        return <TableCell key={key} col={col} row={rowIndex}><span className={styles.numCell}>{line.remainingQuantity}</span></TableCell>
      case 'status':
        return (
          <TableCell key={key} col={col} row={rowIndex}>
            <span className={styles.statusCell} data-status={status}>
              <StatusTag size="sm" tone={view.tone} label={view.label} />
            </span>
          </TableCell>
        )
      case 'toggle':
        return (
          <TableCell key={key} col={col} row={rowIndex}>
            <button
              type="button"
              className={styles.toggle}
              aria-expanded={open}
              aria-controls={present ? detailId : undefined}
              aria-label={`${open ? 'Ocultar' : 'Ver'} auditoría de ${line.productName}`}
              onClick={event => { event.stopPropagation(); toggle() }}
            >
              <span className={styles.chevron} data-open={open} aria-hidden="true">
                <Icon icon="IconArrowBottom" size={12} color="currentColor" />
              </span>
            </button>
          </TableCell>
        )
      default:
        return null
    }
  }

  return (
    <div className={styles.rowGroup} role="rowgroup" data-status={status} data-open={open}>
      <Section
        columnWidth={titles}
        padding="0"
        className={styles.row}
        onClick={toggle}
      >
        {keys.map((key, col) => cell(key, col))}
      </Section>
      {present && (
        <div id={detailId} className={styles.detailWrap} data-expanded={expanded}>
          <div className={styles.detailClip}>
            <InventoryAuditDetail corrected={corrected} line={line} kardexVerified={kardexVerified} />
          </div>
        </div>
      )}
    </div>
  )
})
