'use client'

import {
 DropdownMenu, Icon, useRainbowBorder 
} from 'pkg-components'
import {
 type ReactNode, useRef, useState 
} from 'react'

import { NoticeBadge, useOrderNoticesContext } from '@/container/orders/notifications'
import type { OrderRecord } from '@/container/orders/types'

import {
 clientName, formatCOP, formatOrderTime, parseOrderDate 
} from '../../../../utils/orders'
import { financeOf, financialBadgeOf } from '../../../model/orderBoard'
import styles from './styles.module.css'

export interface OrderCardMoveTarget { id: string; title: string; financial: boolean }

interface Props {
  order: OrderRecord
  /** Keyboard-operable drag handle from KanbanDnd (absent when the card cannot be dragged). */
  dragHandle?: ReactNode
  onOpen: (code: string) => void
  /** Opens the detail with the status-movement history expanded. */
  onHistory?: (code: string) => void
  onCopy: (code: string) => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  busyPdf?: boolean
  /** Destinations allowed by the workflow and the financial policy ("Mover a…"). */
  moveTargets?: OrderCardMoveTarget[]
  /** Payment method name (resolved from the financial catalog by payId). */
  paymentName?: string | null
  onMoveTo?: (code: string, targetColumnId: string) => void
  /** A move of THIS order is waiting for the server. */
  pending?: boolean
  /** The card is being dragged (selection effect). */
  selected?: boolean
  /** Sequence of a move of THIS order just confirmed by the server: plays the success effect once. */
  confirmedSeq?: number | null
  /** Clock used for "hace N min" (injectable for deterministic tests). */
  now?: Date
  /**
   * `board` (default): inside a column, which already names the stage. `list`: on its own, so the
   * card names the stage itself (next to the financial pill) and has no drag-handle gutter.
   */
  layout?: 'board' | 'list'
  /** Operational stage shown in the `list` layout (same title and color as its board column). */
  stage?: { title: string, color: string | null } | null
}

/** "hace 5 min" within the last hour, otherwise the local time of the order. */
export function elapsedLabel (createdAt: string | null | undefined, now: Date): string {
  const date = parseOrderDate(createdAt)
  if (!date) { return '—' }
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000)
  if (minutes >= 0 && minutes < 1) { return 'ahora' }
  if (minutes >= 1 && minutes < 60) { return `hace ${minutes} min` }

  return formatOrderTime(createdAt)
}

/**
 * Compact operational card (default variant, see docs/design/ORDERS_UX_SPECIFICATION.md):
 * code, value and time first; context second; money only when something happened.
 * The operational status is NOT repeated here: the column already says it.
 */
export function OrderCard ({
  order, dragHandle, onOpen, onHistory, onCopy, onPrint, onPdf, busyPdf = false, moveTargets = [], paymentName, onMoveTo, pending = false, selected = false, confirmedSeq = null, now = new Date(), layout = 'board', stage = null
}: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const finance = financeOf(order)
  // Financial dimension, independent from the stage the card sits in.
  const money = financialBadgeOf(order)
  const client = clientName(order)
  const items = order.itemsCount ?? null
  const context = [
    order.table?.tableName ?? null,
    items !== null ? `${items} ${items === 1 ? 'producto' : 'productos'}` : null,
    paymentName ?? null,
    client
  ].filter(Boolean).join(' · ')
  // Sale details worth a glance, only when they exist.
  const positive = (value: number | null | undefined): value is number => typeof value === 'number' && value > 0
  const details = [
    positive(order.valueDelivery) ? { key: 'delivery', label: 'Domicilio', value: order.valueDelivery } : null,
    positive(order.discountAmount) ? { key: 'discount', label: 'Descuento', value: -order.discountAmount } : null,
    positive(order.tip) ? { key: 'tip', label: 'Propina', value: order.tip } : null
  ].filter((detail): detail is { key: string, label: string, value: number } => detail !== null)
  const code = order.pCodeRef
  const { openSend } = useOrderNoticesContext()

  const openMenu = () => {
    const rect = menuButton.current?.getBoundingClientRect()
    setMenu(rect ? { x: rect.right - 200, y: rect.bottom + 4 } : { x: 0, y: 0 })
  }
  const closeMenu = () => {
    setMenu(null)
    menuButton.current?.focus()
  }
  const options = [
    { optionName: 'Abrir detalle', icon: 'IconArrowRight', action: () => onOpen(code) },
    ...(onHistory ? [{ optionName: 'Historial de estados', icon: 'IconHistory', action: () => onHistory(code) }] : []),
    { optionName: 'Copiar código', icon: 'IconCopy', action: () => onCopy(code) },
    { optionName: 'Imprimir', icon: 'IconPrint', action: () => onPrint(code) },
    { optionName: busyPdf ? 'Generando PDF…' : 'Descargar PDF', icon: 'IconDownload', action: () => onPdf(code), disabled: busyPdf },
    ...(openSend ? [{ optionName: 'Enviar estado por WhatsApp', icon: 'IconWhatsApp', action: () => openSend(code) }] : []),
    ...moveTargets.map((target, index) => ({
      optionName: `Mover a ${target.title}${target.financial ? ' · financiero' : ''}`,
      icon: 'IconArrowRight',
      separatorBefore: index === 0,
      disabled: pending || !onMoveTo,
      action: () => onMoveTo?.(code, target.id)
    }))
  ]

  // Visual state only: drag = selection, waiting for the server = processing, confirmed = success.
  // A failed move just ends `pending`: the effect stops at once and the error notice takes over.
  const glow = useRainbowBorder({
    active: pending || confirmedSeq !== null || selected,
    variant: pending ? 'processing' : confirmedSeq !== null ? 'success' : 'selection',
    trigger: confirmedSeq,
    radius: 'var(--border-radius-sm, 10px)',
    edge: 'var(--border-width-xs, 1px)',
    // Discreet in a dense board: subtle sparkles, on <body> so the swipe container cannot clip them.
    sparkles: true,
    sparkleIntensity: 'subtle'
  })

  const moneyPill = money && (
    <span className={styles.money} data-tone={money.tone} title="Situación financiera de la venta">
      <span className={styles.srOnly}>Situación financiera: </span>{money.label}
    </span>
  )

  return (
    <article
      {...glow.props}
      className={`${styles.card} ${glow.props.className}`}
      data-layout={layout}
      data-pending={pending}
      aria-busy={pending}
    >
      <div className={styles.top}>
        {dragHandle}
        <button className={styles.code} type="button" onClick={() => onOpen(code)} aria-label={`Ver detalle de la orden ${code}`}>
          #{code}
        </button>
        <NoticeBadge code={code} columnId={order.boardColumnId} />
        <time className={styles.time} dateTime={order.createdAt ?? undefined} title={order.createdAt ?? ''}>
          {elapsedLabel(order.createdAt, now)}
        </time>
        <button
          ref={menuButton}
          type="button"
          className={styles.more}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          aria-label={`Acciones de la orden ${code}`}
          // While open, keep the menu's outside-mousedown from closing it before this click toggles it.
          onMouseDown={event => { if (menu !== null) { event.stopPropagation() } }}
          onClick={() => { if (menu !== null) { closeMenu() } else { openMenu() } }}
        >
          {/* While saving, the loader takes the menu's own slot: same size, no layout shift. */}
          {pending
            ? <span className={styles.spinner} aria-hidden="true" />
            : <Icon icon="IconDost" size={18} color="currentColor" />}
        </button>
      </div>

      <div className={styles.valueRow}>
        <p className={styles.amount}>
          {formatCOP(finance.amount)}
          {finance.state === 'FULLY_REFUNDED' && <span className={styles.amountNote}> neto</span>}
        </p>
        {layout === 'board' && moneyPill}
      </div>
      {/* Two dimensions side by side, never merged: where the order is, and what happened with its money. */}
      {layout === 'list' && (stage || moneyPill) && (
        <div className={styles.badges}>
          {stage && (
            <span className={styles.stage} title="Seguimiento del pedido">
              <i aria-hidden="true" style={{ background: stage.color ?? 'var(--color-neutral-gray-silver)' }} />
              <span className={styles.srOnly}>Seguimiento: </span>{stage.title}
            </span>
          )}
          {moneyPill}
        </div>
      )}

      {context && <p className={styles.context}>{context}</p>}
      {details.length > 0 && (
        <dl className={styles.details}>
          {details.map(detail => (
            <div key={detail.key} className={styles.detail}>
              <dt>{detail.label}</dt>
              <dd>{formatCOP(detail.value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {money?.standing === 'CORRECTED' && (
        <p className={styles.breakdown}>Versión reemplazada · Antes {formatCOP(finance.originalAmount)}</p>
      )}
      {finance.refundedAmount !== null && (
        <p className={styles.breakdown}>
          Original {formatCOP(finance.originalAmount)} · Devuelto {formatCOP(finance.refundedAmount)}
        </p>
      )}
      {money?.refundPending && <span className={styles.flag} data-tone="warning">Reembolso pendiente</span>}
      <span className={styles.srOnly} role="status">{pending ? `Guardando ${code}…` : ''}</span>

      <DropdownMenu
        show={menu !== null}
        position={menu ?? undefined}
        onClose={closeMenu}
        options={options}
        ariaLabel={`Acciones de la orden ${code}`}
      />
    </article>
  )
}
