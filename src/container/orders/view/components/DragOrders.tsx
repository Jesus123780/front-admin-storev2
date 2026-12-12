'use client'

import type { OrderBoardColumnRule } from 'npm-pkg-hook'
import {
  HorizontalScrollWrapper,
  Icon,
  type KanbanColumn,
  type KanbanColumnMove,
  KanbanDnd,
  type KanbanMove,
  Pagination
} from 'pkg-components'
import { SwipeableCard } from 'pkg-components/stories/molecules/SwipeableCard'
import {
 useCallback, useEffect, useMemo, useState
} from 'react'

import type { OrderRecord } from '../../types'
import {
  canMoveBetween, isReorderableColumn, moveTargetsFrom, type OrderBoardModel, UNCLASSIFIED_COLUMN_ID
} from '../model/orderBoard'
import styles from './styles.module.css'
import { OrderCard } from './ViewOrder/OrderCard'

type BoardItem = { id: string; order: OrderRecord; columnId: string }

export interface DragOrdersProps {
  /** Grouping and columns from the shared board model (single source of truth). */
  model: OrderBoardModel
  /** Every board column, also the ones hidden by a filter: "Mover a…" may target them. */
  allColumns: readonly OrderBoardColumnRule[]
  onOpen: (code: string) => void
  onHistory?: (code: string) => void
  onCopy: (code: string) => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  onMove: (code: string, fromColumnId: string, toColumnId: string) => void
  /** New position of an internal column (index among the internal columns). */
  onReorderColumn?: (columnId: string, toIndex: number) => void
  downloadingCode?: string | null
  /** Orders whose move is waiting for the server (per order: other cards stay operable). */
  pendingCodes?: ReadonlySet<string>
  /** RBAC (moveOrderBoardStatus): without it the board is read-only. */
  canMove?: boolean
  /** RBAC (updateOrderStatusPriorities). */
  canReorder?: boolean
  /** payId → payment method name. */
  paymentNames?: ReadonlyMap<string, string>
  /** Server page of each column (getSalesStoreBoard): each column pages on its own. */
  pageInfo?: Readonly<Record<string, { page: number; totalPages: number; totalRecords: number }>>
  onPage?: (columnId: string, page: number) => void
}
/** Scroll container of the board, driven by the HorizontalScrollWrapper minimap. */
const BOARD_SCROLL_ID = 'orders-board-scroll'

/** Derived columns carry a semantic tone; colors are global theme tokens. */
const TONE_COLORS: Record<string, { color: string; backgroundColor: string }> = {
  danger: { color: 'var(--color-text-error)', backgroundColor: 'var(--color-text-error)' },
  warning: { color: 'var(--color-text-warning)', backgroundColor: 'var(--color-text-warning)' },
  neutral: { color: 'var(--color-text-gray-light)', backgroundColor: 'var(--color-neutral-gray-silver)' }
}

const LockGlyph = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M17 9h-1V7a4 4 0 1 0-8 0v2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Zm-7-2a2 2 0 1 1 4 0v2h-4V7Z" />
  </svg>
)

/**
 * Header chips: FINANCIAL columns move money and accounting (governed by sales,
 * refunds and cancellations); INTERNAL ones are operational and follow the store workflow.
 */
export function ColumnBadge ({ rule }: { rule: Pick<OrderBoardColumnRule, 'category' | 'locked' | 'kind'> }) {
  if (rule.category === 'FINANCIAL') {
    return (
      <span className={styles.chipFinancial} title="Afecta dinero y contabilidad. Se gestiona con cobros, devoluciones y cancelaciones.">
        {rule.kind === 'DERIVED' ? 'Calculada · financiera' : 'Financiero'}
      </span>
    )
  }

  return (
    <>
      <span className={styles.chipInternal} title="Estado operativo: no genera movimientos contables.">Interno</span>
      {rule.locked && (
        <span className={styles.chipLocked} title="Aquí termina el camino: no pasa a otra columna; solo se cobra o se cancela.">
          <LockGlyph /> Final
        </span>
      )}
    </>
  )
}

/**
 * Plain-language help for the column "i": what the column is, whether it moves money,
 * and where its orders can go next. One idea per line (the popover keeps line breaks).
 */
export function columnHelp (rule: OrderBoardColumnRule, titleOf: (id: string) => string): string {
  const lines: string[] = []
  if (rule.description?.trim()) { lines.push(rule.description.trim()) }
  const name = rule.title.trim().toUpperCase()

  if (rule.kind === 'DERIVED') {
    lines.push('Se llena sola con las ventas devueltas por completo. No se arrastran órdenes aquí.')
  } else if (rule.category === 'FINANCIAL') {
    if (name === 'CONCLUIDA') { lines.push('Ventas cobradas. Llegan aquí al registrar el pago.') }
    else if (name === 'RECHAZADA') { lines.push('Ventas canceladas. Si estaba cobrada, al soltarla aquí se abre la devolución del dinero.') }
    lines.push('Afecta dinero y contabilidad.')
  } else {
    lines.push('Solo organiza el trabajo: no mueve dinero.')
    if (rule.locked) {
      lines.push('Es el último paso: ya no pasa a otra columna interna.')
    } else if (rule.allowedTargets === null) {
      lines.push('Sus órdenes pueden ir a cualquier columna interna.')
    } else if (rule.allowedTargets.length === 0) {
      lines.push('Sus órdenes no pueden pasar a otra columna interna (revisa el flujo en ⚙).')
    } else {
      lines.push(`Después puede ir a: ${rule.allowedTargets.map(titleOf).join(', ')}.`)
    }
  }
  if (!rule.itemsDraggable && rule.kind !== 'DERIVED') { lines.push('Sus órdenes no se arrastran.') }

  return lines.join('\n')
}

/**
 * Business adapter over KanbanDnd: drag physics live in pkg-components, rules come
 * from the backend (via the board model). Only cross-column drops persist.
 */
export function DragOrders ({
  model,
  allColumns,
  onOpen,
  onHistory,
  onCopy,
  onPrint,
  onPdf,
  onMove,
  onReorderColumn,
  downloadingCode,
  pendingCodes,
  canMove = true,
  canReorder = false,
  paymentNames,
  pageInfo,
  onPage
}: DragOrdersProps) {
  const byId = useMemo(() => new Map(allColumns.map(c => [c.id, c])), [allColumns])
  // One clock per minute for "hace N min" (not a new Date per card per render).
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const isDraggable = useCallback((item: BoardItem) => canMove && item.columnId !== UNCLASSIFIED_COLUMN_ID &&
    byId.get(item.columnId)?.itemsDraggable === true && pendingCodes?.has(item.id) !== true, [byId, canMove, pendingCodes])

  const columns = useMemo((): Array<KanbanColumn<BoardItem>> => {
    /** Shared pagination at the foot of a column; null when it fits in one page. */
    const footerOf = (columnId: string) => {
      const info = pageInfo?.[columnId]
      if (!info || info.totalPages <= 1 || !onPage) { return undefined }
      return (
        <div className={styles.columnPages}>
          <Pagination
            size="sm"
            currentPage={Math.min(info.page, info.totalPages)}
            items={Array.from({ length: info.totalPages }, (_, index) => index + 1)}
            isVisableButtons
            isVisableButtonLeft={info.page > 1}
            isVisableButtonRight={info.page < info.totalPages}
            handleOnClick={(value: number) => onPage(columnId, value)}
            handlePrevPage={() => onPage(columnId, Math.max(1, info.page - 1))}
            handleNextPage={() => onPage(columnId, Math.min(info.totalPages, info.page + 1))}
          />
        </div>
      )
    }
    const result: Array<KanbanColumn<BoardItem>> = model.columns.map(rule => {
      const group = model.groups.get(rule.id) ?? []
      const tone = rule.tone ? TONE_COLORS[rule.tone] : undefined

      return {
        id: rule.id,
        title: rule.title,
        description: columnHelp(rule, id => byId.get(id)?.title ?? id),
        color: rule.color ?? tone?.color,
        backgroundColor: rule.backgroundColor ?? tone?.backgroundColor,
        // Total of the column for the filters (server), not the cards of this page.
        totalCount: pageInfo?.[rule.id]?.totalRecords ?? group.length,
        dropDisabled: !rule.acceptsDrop,
        badge: <ColumnBadge rule={rule} />,
        variant: rule.category === 'FINANCIAL' ? 'highlight' : 'default',
        items: group.map(order => ({ id: order.pCodeRef, order, columnId: rule.id })),
        emptyLabel: rule.kind === 'DERIVED' ? 'Sin órdenes devueltas' : 'Sin órdenes',
        footer: footerOf(rule.id)
      }
    })

    const unclassifiedTotal = pageInfo?.[UNCLASSIFIED_COLUMN_ID]?.totalRecords ?? model.unclassified.length
    if (unclassifiedTotal > 0) {
      result.push({
        id: UNCLASSIFIED_COLUMN_ID,
        title: 'SIN CLASIFICAR',
        description: 'Órdenes en un estado que ya no está en el tablero (por ejemplo, un estado eliminado). Ábrelas para revisarlas.',
        items: model.unclassified.map(order => ({ id: order.pCodeRef, order, columnId: UNCLASSIFIED_COLUMN_ID })),
        dropDisabled: true,
        totalCount: unclassifiedTotal,
        emptyLabel: 'Sin órdenes',
        footer: footerOf(UNCLASSIFIED_COLUMN_ID)
      })
    }

    return result
  }, [model, byId, pageInfo, onPage])

  const handleMove = useCallback(({ itemId, sourceColumnId, targetColumnId }: KanbanMove) => {
    if (sourceColumnId === targetColumnId || pendingCodes?.has(itemId)) { return }
    onMove(itemId, sourceColumnId, targetColumnId)
  }, [onMove, pendingCodes])

  const handleColumnMove = useCallback(({ columnId, targetIndex }: KanbanColumnMove) => {
    onReorderColumn?.(columnId, targetIndex)
  }, [onReorderColumn])

  return (
    <div className={styles.root}>
      {!canMove && <p className={styles.hint} role="note">Vista de solo lectura: tu rol no permite mover órdenes.</p>}
      <KanbanDnd<BoardItem>
        columns={columns}
        ariaLabel="Tablero de órdenes por estado"
        scrollContainerId={BOARD_SCROLL_ID}
        handlePlacement="item"
        // Do NOT pass disabled while a move is pending: RBD's drop animation would
        // lose its droppable. Pending moves are guarded per order instead.
        isItemDragDisabled={item => !isDraggable(item)}
        canDrop={(item, source, target) => canMoveBetween(byId.get(source), byId.get(target), item.order) && item.columnId === source}
        onMove={handleMove}
        onColumnMove={canReorder && onReorderColumn ? handleColumnMove : undefined}
        isColumnDragDisabled={column => {
          const rule = byId.get(column.id)
          return !rule || !isReorderableColumn(rule)
        }}
        renderItem={(item, context) => {
          const targets = canMove
            ? moveTargetsFrom(item.columnId, allColumns, item.order).map(t => ({ id: t.id, title: t.title, financial: t.category === 'FINANCIAL' }))
            : []

          const code = item.order.pCodeRef
          const busy = downloadingCode === item.id
          return (
            <SwipeableCard
              // Quick actions only: nothing destructive, no full-swipe action, no rotation, shake or tinted gradient.
              swipeDirections="left"
              swipeWidth={176}
              className={styles.swipe}
              wrapperStyle={{ width: '100%' }}
              allowFullSwipe={false}
              deleteDirections="none"
              motion="smooth"
              closeOnActionClick
              closeOnOutsideClick
              ariaLabel={`Acciones rápidas de la orden ${code}`}
              rightActions={
                <div className={styles.quickActions} data-swipe-action-panel>
                  <button type="button" onClick={() => onOpen(code)} aria-label={`Abrir orden ${code}`}>
                    <Icon icon="IconArrowRight" size={16} color="currentColor" /><span>Abrir</span>
                  </button>
                  <button type="button" onClick={() => onPrint(code)} aria-label={`Imprimir orden ${code}`}>
                    <Icon icon="IconPrint" size={16} color="currentColor" /><span>Imprimir</span>
                  </button>
                  <button type="button" onClick={() => onPdf(code)} disabled={busy} aria-label={`Descargar PDF de ${code}`}>
                    <Icon icon="IconPdf" size={16} color="currentColor" /><span>{busy ? '…' : 'PDF'}</span>
                  </button>
                  <button type="button" onClick={() => onCopy(code)} aria-label={`Copiar código ${code}`}>
                    <Icon icon="IconCopy" size={16} color="currentColor" /><span>Copiar</span>
                  </button>
                </div>
              }
            >
            <OrderCard
              order={item.order}
              dragHandle={isDraggable(item) ? context.dragHandle : <span className={styles.handleSpacer} aria-hidden="true" />}
              onOpen={onOpen}
              onHistory={onHistory}
              onCopy={onCopy}
              onPrint={onPrint}
              onPdf={onPdf}
              busyPdf={downloadingCode === item.id}
              moveTargets={targets}
              paymentName={item.order.payId ? paymentNames?.get(String(item.order.payId)) ?? null : null}
              onMoveTo={(code, to) => onMove(code, item.columnId, to)}
              pending={pendingCodes?.has(item.id) === true}
              now={now}
            />
            </SwipeableCard>
          )
        }}
      />
      {/* Jira-style minimap to move horizontally across many columns (mouse / touch);
          keyboard users scroll the focusable board region itself. */}
      <HorizontalScrollWrapper targetId={BOARD_SCROLL_ID} columns={columns.length} className="orders-board-minimap" />
    </div>
  )
}
