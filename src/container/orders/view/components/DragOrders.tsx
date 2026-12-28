'use client'

import { type OrderBoardColumnRule, type OrderBoardSortMode, useMediaQuery } from 'npm-pkg-hook'
import {
  HorizontalScrollWrapper,
  Icon,
  type KanbanColumn,
  type KanbanColumnMove,
  KanbanDnd,
  type KanbanGroup,
  type KanbanMove,
  Pagination
} from 'pkg-components'
import { SwipeableCard } from 'pkg-components/stories/molecules/SwipeableCard'
import {
 useCallback, useEffect, useMemo, useState
} from 'react'

import { StageNoticeMark } from '../../notifications'
import type { OrderRecord } from '../../types'
import type { BoardPosition } from '../hooks/useBoardMoves'
import {
  canMoveBetween, canReorderCardsIn, CORRECTED_COLUMN_ID, isConcludedLane, isRejectedLane, isReorderableColumn, moveTargetsFrom, type OrderBoardModel,
  sortModeOf, splitBoardColumns, UNCLASSIFIED_COLUMN_ID
} from '../model/orderBoard'
import {
 LANE_ICON, type StageIconName,stageIconOf 
} from '../model/stageIcon'
import { ColumnSortMenu } from './ColumnSortMenu'
import styles from './styles.module.css'
import { OrderCard } from './ViewOrder/OrderCard'

/** Móvil y tableta (también en horizontal): deslizar compite con recorrer el tablero; las mismas acciones están en el menú de la tarjeta. */
const TOUCH_LAYOUT = '(max-width: 960px), (pointer: coarse)'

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
  /**
   * `position`: the cards right above and below where it was dropped (board drags only). A
   * same-column drop only carries a position (reordering).
   */
  onMove: (code: string, fromColumnId: string, toColumnId: string, position?: BoardPosition) => void
  /** New position of an internal column (index among the internal columns). */
  onReorderColumn?: (columnId: string, toIndex: number) => void
  downloadingCode?: string | null
  /** Orders whose move is waiting for the server (per order: other cards stay operable). */
  pendingCodes?: ReadonlySet<string>
  /** Last move the server confirmed: that card plays its success effect once. */
  lastMoved?: { code: string, seq: number } | null
  /** RBAC (moveOrderBoardStatus): without it the board is read-only. */
  canMove?: boolean
  /** RBAC (updateOrderStatusPriorities). */
  canReorder?: boolean
  /** payId → payment method name. */
  paymentNames?: ReadonlyMap<string, string>
  /** Server page of each column (getSalesStoreBoard): each column pages on its own. */
  pageInfo?: Readonly<Record<string, { page: number; totalPages: number; totalRecords: number }>>
  onPage?: (columnId: string, page: number) => void
  /** Opens the stages/workflow editor; absent when the role cannot configure them. */
  onManageStatuses?: () => void
  /** Opens the WhatsApp notices of the stages; absent when the role cannot configure them. */
  onManageNotices?: () => void
  /** Changes a stage's card order (absent: read only, the header only shows it). */
  onColumnSort?: (columnId: string, mode: OrderBoardSortMode) => void
  /** Stage whose order is being saved. */
  savingSortColumnId?: string | null
}
/** Scroll container of the board, driven by the HorizontalScrollWrapper minimap. */
const BOARD_SCROLL_ID = 'orders-board-scroll'

/** Remembers on this device whether the financial panel stays open; folded by default. */
export const FINANCIAL_PANEL_KEY = 'orders-board-financial-panel'

/** Folded, the panel still shows each lane's total, so «Concluida» is always in sight. */
const useFinancialPanel = (): [boolean, (collapsed: boolean) => void] => {
  const [collapsed, setCollapsed] = useState(true)
  // After mount: the server cannot know the preference.
  useEffect(() => {
    try { setCollapsed(window.localStorage.getItem(FINANCIAL_PANEL_KEY) !== 'open') } catch { /* storage blocked: default */ }
  }, [])
  const change = useCallback((next: boolean) => {
    setCollapsed(next)
    try { window.localStorage.setItem(FINANCIAL_PANEL_KEY, next ? 'collapsed' : 'open') } catch { /* storage blocked: only this visit */ }
  }, [])

  return [collapsed, change]
}

/** Financial lanes by meaning (state/kind); the store's stages by name hint, initial otherwise. */
const columnIconOf = (rule: OrderBoardModel['columns'][number]): StageIconName | null =>
  isConcludedLane(rule) ? LANE_ICON.concluded
    : isRejectedLane(rule) ? LANE_ICON.rejected
      : rule.id === CORRECTED_COLUMN_ID ? LANE_ICON.corrected
        : rule.kind === 'DERIVED' ? LANE_ICON.refunded
          : stageIconOf(rule.title)
const iconNode = (name: StageIconName | null) => name ? <Icon icon={name} size={16} color="currentColor" style={{ cursor: 'inherit' }} /> : undefined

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
 * Column marks. The region already says whether a column is operational or financial, so only
 * what changes the behavior of one column is marked: a final stage, a lane the system fills.
 */
export function ColumnBadge ({ rule }: { rule: Pick<OrderBoardColumnRule, 'category' | 'locked' | 'kind' | 'state'> }) {
  if (rule.category === 'FINANCIAL') {
    if (rule.kind === 'DERIVED') { return <span className={styles.chipSystem}>Calculada</span> }
    if (isConcludedLane(rule)) { return <span className={styles.chipSystem}>Sin etapa asignada</span> }
    return null
  }
  if (!rule.locked) { return null }

  return (
    <span className={styles.chipLocked} title="Última etapa: el pedido no pasa a otra etapa.">
      <LockGlyph /> Final
    </span>
  )
}

/**
 * Plain-language help for the column "i": what the column is, whether it moves money,
 * and where its orders can go next. One idea per line (the popover keeps line breaks).
 * Rules come from the column (kind, state, workflow), never from its name.
 */
export function columnHelp (rule: OrderBoardColumnRule, titleOf: (id: string) => string): string {
  const lines: string[] = []
  if (rule.description?.trim()) { lines.push(rule.description.trim()) }

  if (rule.kind === 'DERIVED') {
    lines.push(rule.id === CORRECTED_COLUMN_ID
      ? 'Se llena sola al corregir una venta. No se arrastran pedidos aquí.'
      : 'Se llena sola con las ventas devueltas por completo. No se arrastran pedidos aquí.')
  } else if (rule.category === 'FINANCIAL') {
    if (isConcludedLane(rule)) {
      lines.push('Ventas cobradas que no están en ninguna etapa operativa.')
      lines.push('Arrástralas a una etapa para darles seguimiento: su cobro no cambia.')
    } else if (isRejectedLane(rule)) {
      lines.push('Ventas canceladas. Si estaba cobrada, al soltarla aquí se abre la devolución del dinero.')
    }
    lines.push('La controla el sistema: cobros, devoluciones y cancelaciones.')
  } else {
    lines.push('Etapa de tu comercio: no mueve dinero, inventario ni contabilidad.')
    if (rule.locked) {
      lines.push('Es la última etapa: el pedido ya no pasa a otra.')
    } else if (rule.allowedTargets === null) {
      lines.push('Sus pedidos pueden ir a cualquier etapa.')
    } else if (rule.allowedTargets.length === 0) {
      lines.push('Sus pedidos no pueden pasar a otra etapa (revisa el flujo en ⚙).')
    } else {
      lines.push(`Después puede ir a: ${rule.allowedTargets.map(titleOf).join(', ')}.`)
    }
  }
  if (!rule.itemsDraggable && rule.kind !== 'DERIVED') { lines.push('Sus pedidos no se arrastran.') }

  return lines.join('\n')
}

const emptyLabelOf = (rule: OrderBoardColumnRule): string => {
  if (rule.id === CORRECTED_COLUMN_ID) { return 'Ninguna venta corregida' }
  if (rule.kind === 'DERIVED') { return 'Ninguna venta devuelta por completo' }
  if (isConcludedLane(rule)) { return 'Todas las ventas cobradas tienen etapa' }
  if (isRejectedLane(rule)) { return 'Ninguna venta rechazada' }

  return 'Sin pedidos en esta etapa'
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
  lastMoved = null,
  canMove = true,
  canReorder = false,
  paymentNames,
  pageInfo,
  onPage,
  onManageStatuses,
  onManageNotices,
  onColumnSort,
  savingSortColumnId = null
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
        icon: iconNode(columnIconOf(rule)),
        // Total of the column for the filters (server), not the cards of this page.
        totalCount: pageInfo?.[rule.id]?.totalRecords ?? group.length,
        dropDisabled: !rule.acceptsDrop,
        badge: <ColumnBadge rule={rule} />,
        headerActions: rule.kind === 'STATUS'
          ? (
            <>
              <StageNoticeMark statusId={rule.id} title={rule.title} onOpen={onManageNotices} />
              <ColumnSortMenu columnTitle={rule.title} mode={sortModeOf(rule)} saving={savingSortColumnId === rule.id} onChange={onColumnSort ? mode => onColumnSort(rule.id, mode) : undefined} />
            </>
            )
          : undefined,
        items: group.map(order => ({ id: order.pCodeRef, order, columnId: rule.id })),
        emptyLabel: emptyLabelOf(rule),
        footer: footerOf(rule.id)
      }
    })

    const unclassifiedTotal = pageInfo?.[UNCLASSIFIED_COLUMN_ID]?.totalRecords ?? model.unclassified.length
    if (unclassifiedTotal > 0) {
      result.push({
        id: UNCLASSIFIED_COLUMN_ID,
        title: 'SIN ETAPA VÁLIDA',
        description: 'Pedidos en una etapa que ya no existe (por ejemplo, una etapa eliminada). Ábrelos para revisarlos.',
        items: model.unclassified.map(order => ({ id: order.pCodeRef, order, columnId: UNCLASSIFIED_COLUMN_ID })),
        dropDisabled: true,
        icon: iconNode(LANE_ICON.unclassified),
        backgroundColor: 'var(--color-text-warning)',
        totalCount: unclassifiedTotal,
        emptyLabel: 'Sin pedidos',
        footer: footerOf(UNCLASSIFIED_COLUMN_ID)
      })
    }

    return result
  }, [model, byId, pageInfo, onPage, onColumnSort, savingSortColumnId, onManageNotices])

  const [financialCollapsed, setFinancialCollapsed] = useFinancialPanel()

  /**
   * Two regions, never one sequence: the store's operational stages (main, scrolls) and the
   * system-controlled financial lanes (aside). Cards still move between them under the same rules.
   */
  const groups = useMemo((): KanbanGroup[] => {
    const { operational, financial } = splitBoardColumns(model.columns)
    const operationalIds = operational.map(c => c.id)
    if (columns.some(c => c.id === UNCLASSIFIED_COLUMN_ID)) { operationalIds.push(UNCLASSIFIED_COLUMN_ID) }
    const result: KanbanGroup[] = []
    // A column filter may hide a whole region: show only the regions that have columns, except the
    // operational one when the store has no stages at all (its empty state explains how to start).
    const storeHasStages = allColumns.some(c => c.category !== 'FINANCIAL')
    // Workflow on (allowedTargets !== null) but without any transition: no order can change stage.
    const stages = allColumns.filter(c => c.category === 'INTERNAL' && c.kind === 'STATUS')
    const flowBlocked = stages.length > 1 && stages.every(c => c.allowedTargets !== null && c.allowedTargets.length === 0)
    if (operationalIds.length > 0 || !storeHasStages) {
      result.push({
        id: 'operational',
        title: 'Seguimiento del pedido',
        badge: <span className={styles.chipEditable}><Icon icon="IconEdit" size={11} color="currentColor" />Etapas de tu comercio</span>,
        description: flowBlocked
          ? (
            <>
              Mueve cada pedido por las etapas que definiste. No cambia cobros, inventario ni contabilidad.
              <span className={styles.flowWarning} role="status">
                Tu flujo de etapas está activo pero no tiene pasos permitidos: ningún pedido puede cambiar de etapa.
                {onManageStatuses ? ' Usa «Configurar etapas» para definir a qué etapa puede pasar cada una.' : ' Pide a un administrador que configure el flujo.'}
              </span>
            </>
            )
          : 'Mueve cada pedido por las etapas que definiste. No cambia cobros, inventario ni contabilidad.',
        headerActions: onManageStatuses
          ? <button type="button" className={styles.groupAction} onClick={onManageStatuses}><Icon icon="IconConfig" size={14} color="currentColor" />Configurar etapas</button>
          : undefined,
        columnIds: operationalIds,
        placement: 'main',
        emptyState: (
          <div className={styles.groupEmpty}>
            <strong>Tu comercio aún no tiene etapas de seguimiento</strong>
            <p>Crea etapas como «En cocina» o «En camino» para organizar la preparación y entrega. Tus ventas cobradas siguen en Situación financiera.</p>
            {onManageStatuses && <button type="button" className={styles.groupAction} onClick={onManageStatuses}><Icon icon="IconConfig" size={14} color="currentColor" />Crear etapas</button>}
          </div>
        )
      })
    }
    if (financial.length > 0) {
      result.push({
        id: 'financial',
        title: 'Situación financiera',
        badge: <span className={styles.chipSystem}><LockGlyph />Automática</span>,
        description: 'La define el sistema al cobrar, devolver o cancelar. Una venta cobrada puede estar en cualquier etapa.',
        columnIds: financial.map(c => c.id),
        placement: 'aside',
        // Without stages of its own the store works from these lanes: they stay open.
        collapsible: storeHasStages ? { collapsed: financialCollapsed, onChange: setFinancialCollapsed } : undefined
      })
    }

    return result
  }, [model.columns, columns, allColumns, onManageStatuses, financialCollapsed, setFinancialCollapsed])

  const touch = useMediaQuery(TOUCH_LAYOUT)

  const handleMove = useCallback(({ itemId, sourceColumnId, targetColumnId, targetIndex }: KanbanMove) => {
    if (pendingCodes?.has(itemId)) { return }
    // Neighbours where it landed (RBD's index is the final one, the card itself excluded).
    const others = (columns.find(c => c.id === targetColumnId)?.items ?? []).filter(item => item.id !== itemId)
    const target = byId.get(targetColumnId)
    // A column ordered by date has no positions: the card enters it by date.
    const position = target && sortModeOf(target) === 'MANUAL'
      ? { above: others[targetIndex - 1]?.id ?? null, below: others[targetIndex]?.id ?? null }
      : undefined
    if (sourceColumnId === targetColumnId && !position) { return }
    onMove(itemId, sourceColumnId, targetColumnId, position)
  }, [byId, columns, onMove, pendingCodes])

  // Reorder inside a column: the store's stages and the lanes that take drops, for whoever can move.
  const canReorderCards = useCallback((column: KanbanColumn<BoardItem>): boolean => {
    return canMove && canReorderCardsIn(byId.get(column.id)) && column.items.length > 1
  }, [byId, canMove])

  const handleColumnMove = useCallback(({ columnId, targetIndex }: KanbanColumnMove) => {
    onReorderColumn?.(columnId, targetIndex)
  }, [onReorderColumn])

  return (
    <div className={styles.root}>
      {!canMove && <p className={styles.hint} role="note">Vista de solo lectura: tu rol no permite mover órdenes.</p>}
      <KanbanDnd<BoardItem>
        columns={columns}
        groups={groups}
        ariaLabel="Tablero de pedidos: seguimiento y situación financiera"
        scrollContainerId={BOARD_SCROLL_ID}
        handlePlacement="item"
        // Do NOT pass disabled while a move is pending: RBD's drop animation would
        // lose its droppable. Pending moves are guarded per order instead.
        isItemDragDisabled={item => !isDraggable(item)}
        canDrop={(item, source, target) => canMoveBetween(byId.get(source), byId.get(target), item.order) && item.columnId === source}
        onMove={handleMove}
        canReorder={canReorderCards}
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
          const card = (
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
              selected={context.dragging}
              confirmedSeq={lastMoved?.code === item.id ? lastMoved.seq : null}
              now={now}
            />
          )
          if (touch) { return card }

          return (
            <SwipeableCard
              // Quick actions only: nothing destructive, no full-swipe action, no rotation, shake or tinted gradient.
              swipeDirections="left"
              // Compacto: el panel no debe desplazar la tarjeta más allá de un tercio de la columna.
              swipeWidth={128}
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
                    <Icon icon="IconDownload" size={16} color="currentColor" /><span>{busy ? '…' : 'PDF'}</span>
                  </button>
                  <button type="button" onClick={() => onCopy(code)} aria-label={`Copiar código ${code}`}>
                    <Icon icon="IconCopy" size={16} color="currentColor" /><span>Copiar</span>
                  </button>
                </div>
              }
            >
              {card}
            </SwipeableCard>
          )
        }}
      />
      {/* Jira-style minimap to move horizontally across many columns (mouse / touch);
          keyboard users scroll the focusable board region itself. */}
      <HorizontalScrollWrapper targetId={BOARD_SCROLL_ID} columns={groups[0]?.placement === 'main' ? groups[0].columnIds.length : 0} className={`orders-board-minimap ${styles.boardMinimap}`} />
    </div>
  )
}
