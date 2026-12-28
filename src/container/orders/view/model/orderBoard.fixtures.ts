import type { OrderBoardColumnRule, SaleSettlement } from 'npm-pkg-hook'

import type { OrderRecord, OrderStatusType } from '../../types'

/**
 * Deterministic fixture built from the four real regression orders (29 nov 2026).
 * Columns mirror `getOrderBoardColumns` with the workflow on:
 * ESPERA → ACEPTADA, LISTOS final.
 */
const column = (id: string, title: string, state: number | null, extra: Partial<OrderBoardColumnRule> = {}): OrderBoardColumnRule => ({
  id, kind: 'STATUS', title, description: null, color: null, backgroundColor: null, tone: null, state,
  acceptsDrop: true, itemsDraggable: true, category: state === 4 || state === 5 ? 'FINANCIAL' : 'INTERNAL',
  locked: false, allowedTargets: null, sortMode: 'MANUAL', ...extra
})

export const BOARD_COLUMNS: OrderBoardColumnRule[] = [
  column('st-wait', 'ESPERA', 0, { allowedTargets: ['st-accepted'] }),
  column('st-accepted', 'ACEPTADA', 1, { allowedTargets: ['st-process'] }),
  column('st-process', 'EN PROCESO', 2, { allowedTargets: ['st-ready'] }),
  column('st-ready', 'LISTOS', 3, { locked: true, allowedTargets: [] }),
  column('st-concluded', 'CONCLUIDA', 4),
  column('REFUNDED', 'DEVUELTAS', null, { kind: 'DERIVED', category: 'FINANCIAL', acceptsDrop: false, itemsDraggable: false, tone: 'danger', locked: true, allowedTargets: [] }),
  column('CORRECTED', 'CORREGIDAS', null, { kind: 'DERIVED', category: 'FINANCIAL', acceptsDrop: false, itemsDraggable: false, tone: 'neutral', locked: true, allowedTargets: [] }),
  column('st-rejected', 'RECHAZADA', 5, { itemsDraggable: false })
]

export const BOARD_STATUSES: OrderStatusType[] = BOARD_COLUMNS.filter(c => c.kind === 'STATUS').map((c, priority) => ({
  idStatus: c.id, name: c.title, state: c.state ?? 0, priority, color: '#000000', backgroundColor: '#ffffff'
}))

const settlement = (state: SaleSettlement['state'], refundedMinor: string, refundPending = false): SaleSettlement => ({
  state, refundPending, originalMinor: '700000', confirmedRefundMinor: refundedMinor,
  pendingRefundMinor: refundPending ? '700000' : '0',
  netMinor: String(BigInt(700000) - BigInt(refundedMinor)), returnedUnits: refundedMinor === '0' ? 0 : 1, lastRefundAt: null
})

const concluded = { idStatus: 'st-concluded', name: 'CONCLUIDA', state: 4 }

export const REGRESSION_ORDERS: OrderRecord[] = [
  { pCodeRef: 'T-11203789', status: 'ACEPTADA', statusOrder: concluded, boardStatusId: 'st-accepted', boardColumnId: 'st-accepted',
    createdAt: '2026-11-29T20:50:00.000Z', netTotal: 7000, settlement: settlement('PAID', '0') },
  { pCodeRef: 'T-30146960', status: 'LISTOS', statusOrder: concluded, boardStatusId: 'st-ready', boardColumnId: 'st-ready',
    createdAt: '2026-11-29T20:52:00.000Z', netTotal: 7000, settlement: settlement('PAID', '0') },
  { pCodeRef: 'T-82319184', status: 'CONCLUIDA', statusOrder: concluded, boardStatusId: null, boardColumnId: 'REFUNDED',
    createdAt: '2026-11-29T21:00:00.000Z', netTotal: 7000, settlement: settlement('FULLY_REFUNDED', '700000') },
  { pCodeRef: 'T-18344145', status: 'CONCLUIDA', statusOrder: concluded, boardStatusId: null, boardColumnId: 'st-concluded',
    createdAt: '2026-11-29T20:55:00.000Z', netTotal: 7000, settlement: settlement('PAID', '0', true) }
]
