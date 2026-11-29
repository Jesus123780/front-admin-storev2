'use client'

// Keep these imports aligned with the local app's actual exports.
import type { OrderBoardColumnRule } from 'npm-pkg-hook'
import {
  Column,
  getGlobalStyle,
  Icon,
  type KanbanColumn,
  KanbanDnd,
  type KanbanMove
} from 'pkg-components'
import { SwipeableCard } from 'pkg-components/stories/molecules/SwipeableCard'
import { useMemo, useState } from 'react'

import type { OrderRecord, OrderStatusType } from '../../types'
import { orderStatusName } from '../../utils/orders'
import styles from './styles.module.css'
import { OrderCard } from './ViewOrder/OrderCard'

type BoardItem = {
  id: string
  order: OrderRecord
  /** Operational status of the order (badge); kept even in derived columns. */
  status?: OrderStatusType
  /** Column rule from the backend: cards of this column cannot be dragged. */
  locked?: boolean
}

export interface DragOrdersProps {
  orders: OrderRecord[]
  /** Visible columns and their rules, as decided by the backend (getOrderBoardColumns). */
  boardColumns: OrderBoardColumnRule[]
  /** Status catalog, used for the operational badge of each card. */
  statusTypes: OrderStatusType[]
  onOpen: (code: string) => void
  onPrint: (code: string) => void
  onPdf: (code: string) => void
  onMove: (code: string, fromColumnId: string, toColumnId: string) => void
  downloadingCode?: string | null
  movingCode?: string | null
  lastMovedCode?: string | null
  /** RBAC (moveOrderBoardStatus): without it the board is read-only. */
  canMove?: boolean
}

const PAGE_SIZE = 24
const UNCLASSIFIED_ID = '__unclassified__'

/** Derived columns carry a semantic tone; colors are global theme tokens. */
const TONE_COLORS: Record<string, { color: string; backgroundColor: string }> = {
  danger: { color: 'var(--color-text-error)', backgroundColor: 'var(--color-primary-red-bg)' },
  warning: { color: 'var(--color-text-warning)', backgroundColor: 'var(--color-feedback-warning-light)' },
  neutral: { color: 'var(--color-text-gray-light)', backgroundColor: 'var(--color-neutral-gray-white)' }
}

const LockGlyph = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M17 9h-1V7a4 4 0 1 0-8 0v2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Zm-7-2a2 2 0 1 1 4 0v2h-4V7Z" />
  </svg>
)

/**
 * Header chips: FINANCIAL columns move money and accounting (governed by sales
 * and cancellations); INTERNAL ones are operational and follow the store workflow.
 */
export function ColumnBadge ({ rule }: { rule: Pick<OrderBoardColumnRule, 'category' | 'locked' | 'allowedTargets'> }) {
  if (rule.category === 'FINANCIAL') {
    return (
      <span className={styles.chipFinancial} title="Mueve dinero y contabilidad. Se gestiona con ventas, devoluciones y cancelaciones.">
        Financiero · afecta la contabilidad
      </span>
    )
  }

  return (
    <>
      <span className={styles.chipInternal} title="Estado operativo: no genera movimientos contables.">Interno</span>
      {rule.locked && (
        <span className={styles.chipLocked} title="Estado final del flujo: las órdenes no pueden salir de aquí.">
          <LockGlyph /> Final
        </span>
      )}
    </>
  )
}

/**
 * Puts each order in the column the backend assigned (boardColumnId). Orders
 * whose column is not visible or unknown go to "SIN CLASIFICAR"; when the
 * backend did not send a column (older API), fall back to the status.
 */
export function classifyBoardOrders (orders: readonly OrderRecord[], boardColumns: readonly OrderBoardColumnRule[],
  statusTypes: readonly OrderStatusType[]) {
  const statusesById = new Map(statusTypes.map(status => [status.idStatus, status]))
  const statusesByName = new Map(statusTypes.map(status => [status.name, status]))
  const groups = new Map<string, BoardItem[]>(boardColumns.map(column => [column.id, []]))
  const rules = new Map(boardColumns.map(column => [column.id, column]))
  const unclassified: BoardItem[] = []

  for (const order of orders) {
    const status = (order.boardStatusId ? statusesById.get(order.boardStatusId as unknown as string) : undefined) ??
      statusesByName.get(orderStatusName(order, statusTypes as OrderStatusType[]))
    const columnId = order.boardColumnId ?? status?.idStatus
    const rule = columnId ? rules.get(columnId) : undefined
    if (rule) { groups.get(rule.id)!.push({ id: order.pCodeRef, order, status, locked: !rule.itemsDraggable }) }
    else { unclassified.push({ id: order.pCodeRef, order, status, locked: true }) }
  }

  return { groups, unclassified }
}

/**
 * Business adapter. Drag physics/renderClone belong to pkg-components.
 * Only cross-column drops persist: changes to the order inside the same
 * column are not saved as a custom sequence. Column rules come from the backend.
 */
export function DragOrders({
  orders,
  boardColumns,
  statusTypes,
  onOpen,
  onPrint,
  onPdf,
  onMove,
  downloadingCode,
  movingCode,
  lastMovedCode,
  canMove = true
}: DragOrdersProps) {
  const [limits, setLimits] = useState<Record<string, number>>({})

  const columns = useMemo((): KanbanColumn<BoardItem>[] => {
    const { groups, unclassified } = classifyBoardOrders(orders, boardColumns, statusTypes)

    const result: KanbanColumn<BoardItem>[] = boardColumns.map(rule => {
      const group = groups.get(rule.id) ?? []
      const sorted = lastMovedCode
        ? [...group].sort((a, b) =>
          Number(b.id === lastMovedCode) - Number(a.id === lastMovedCode))
        : group
      const limit = limits[rule.id] ?? PAGE_SIZE
      const tone = rule.tone ? TONE_COLORS[rule.tone] : undefined

      return {
        id: rule.id,
        title: rule.title,
        description: rule.description ?? undefined,
        color: rule.color ?? tone?.color,
        backgroundColor: rule.backgroundColor ?? tone?.backgroundColor,
        totalCount: group.length,
        dropDisabled: !rule.acceptsDrop,
        badge: rule.category ? <ColumnBadge rule={rule} /> : undefined,
        variant: rule.category === 'FINANCIAL' ? 'highlight' : 'default',
        items: sorted.slice(0, limit),
        emptyLabel: rule.kind === 'DERIVED' ? 'Sin órdenes en esta columna' : 'Sin órdenes en este estado',
        footer: group.length > limit ? (
          <button
            type="button"
            className={styles.more}
            onClick={() => setLimits(previous => ({
              ...previous,
              [rule.id]: limit + PAGE_SIZE
            }))}
          >
            Mostrar {Math.min(PAGE_SIZE, group.length - limit)} más
            {' '}({group.length - limit} restantes)
          </button>
        ) : undefined
      }
    })

    if (unclassified.length) {
      result.push({
        id: UNCLASSIFIED_ID,
        title: 'SIN CLASIFICAR',
        items: unclassified,
        dropDisabled: true,
        totalCount: unclassified.length,
        emptyLabel: 'Sin órdenes sin clasificar'
      })
    }

    return result
  }, [orders, boardColumns, statusTypes, limits, lastMovedCode])

  const handleMove = ({
    itemId,
    sourceColumnId,
    targetColumnId
  }: KanbanMove) => {
    if (
      movingCode ||
      sourceColumnId === targetColumnId ||
      sourceColumnId === UNCLASSIFIED_ID ||
      targetColumnId === UNCLASSIFIED_ID
    ) { return }
    // Column rules (acceptsDrop / itemsDraggable) are enforced by KanbanDnd and, again, by the backend.

    onMove(itemId, sourceColumnId, targetColumnId)
  }

  return (
    <div className={styles.root}>
      <div className={styles.hint} role="note">
        <Icon icon="IconDrag" size={16} color="currentColor" />
        {canMove
          ? <>Arrastra desde el asa superior hacia otra columna. Los cambios se guardan en el servidor.
            {' '}Las columnas punteadas son financieras: mover ahí cobra, cancela o refleja devoluciones.</>
          : 'Vista de solo lectura: tu rol no permite cambiar el estado de las órdenes.'}
      </div>
      <KanbanDnd<BoardItem>
        columns={columns}
        ariaLabel="Tablero de órdenes organizado por estados"
        // Do NOT pass disabled={Boolean(movingCode)} here: movingCode becomes
        // truthy during RBD's drop animation and disables the active droppable.
        // The handler guards concurrent operations without changing drag props.
        isItemDragDisabled={item => !canMove || item.locked === true}
        onMove={handleMove}
        renderItem={(item, context) => (
          <SwipeableCard
            swipeDirections="both"
            swipeWidth={110}
            deleteOnKeyboard
            rightActions={
              <Column
                style={{
                  width: '100%',
                  height: '100%',
                  minHeight: 150,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '8px 0',
                  boxSizing: 'border-box'
                }}
              >
                {/* Eliminar */}
                <button
                  type='button'
                  title='Eliminar producto'
                  onClick={(event) => {
                    event.stopPropagation()

                  }}
                  style={{
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                    borderRadius: 12,
                    backgroundColor: getGlobalStyle(
                      '--color-primary-red-bg'
                    )
                  }}
                >
                  <Icon
                    icon='IconDelete'
                    color={getGlobalStyle(
                      '--color-icons-primary'
                    )}
                    size={18}
                  />
                </button>

                {/* Comentario */}
                <button
                  type='button'
                  title='Agregar comentario'
                  onClick={(event) => {
                    event.stopPropagation()
                  }}
                  style={{
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                    borderRadius: 12,
                    backgroundColor: getGlobalStyle(
                      '--color-feedback-success-dark'
                    )
                  }}
                >
                  <Icon
                    icon='IconComment'
                    color={getGlobalStyle(
                      '--color-icons-white'
                    )}
                    size={18}
                  />
                </button>

                {/* Complementos */}
                <button
                  type='button'
                  title='Abrir orden'
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpen(String(item?.order?.pCodeRef))
                  }}
                  style={{
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                    borderRadius: 12,
                    backgroundColor: getGlobalStyle(
                      '--color-neutral-gray-white'
                    )
                  }}
                >
                  <Icon
                    size={20}
                    icon='IconListBullet'
                  />
                </button>
              </Column>
            }
            motion="snappy"
            animationDuration={450}
            exitDuration={250}
            rotateOnSwipe={2}
            scaleOnSwipe={0.02}
            gradientAnimation
            sticky
            shake
            autoClose
            autoCloseDelay={3000}
            onDelete={() => console.log('Eliminación completa')}
            onFullSwipeRight={() => console.log('Archivado')}
          >
            <OrderCard
              order={item.order}
              status={item.status}
              onOpen={onOpen}
              onPrint={onPrint}
              onPdf={onPdf}
              busyPdf={downloadingCode === item.id}
            />
          </SwipeableCard>

        )}
      />
    </div>
  )
}
