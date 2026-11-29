import { classifyBoardOrders } from './DragOrders'

jest.mock('pkg-components', () => ({ KanbanDnd: () => null, Icon: () => null }))
jest.mock('pkg-components/stories/molecules/SwipeableCard', () => ({ SwipeableCard: () => null }))

const statuses = [
  { idStatus: 's4', name: 'CONCLUIDA', color: '', backgroundColor: '', priority: 4, state: 4 },
  { idStatus: 's5', name: 'RECHAZADA', color: '', backgroundColor: '', priority: 5, state: 5 }
]
const columns = [
  { id: 's4', kind: 'STATUS' as const, title: 'CONCLUIDA', description: null, color: null, backgroundColor: null, tone: null, state: 4, acceptsDrop: true, itemsDraggable: true, category: 'FINANCIAL' as const, locked: false, allowedTargets: null },
  { id: 'REFUNDED', kind: 'DERIVED' as const, title: 'DEVUELTAS', description: null, color: null, backgroundColor: null, tone: 'danger', state: null, acceptsDrop: false, itemsDraggable: false, category: 'FINANCIAL' as const, locked: true, allowedTargets: [] },
  { id: 's5', kind: 'STATUS' as const, title: 'RECHAZADA', description: null, color: null, backgroundColor: null, tone: null, state: 5, acceptsDrop: true, itemsDraggable: false, category: 'FINANCIAL' as const, locked: false, allowedTargets: null }
]
const order = (pCodeRef: string, boardColumnId: string | null) => ({ pCodeRef, statusOrder: { name: 'CONCLUIDA' }, status: 'CONCLUIDA', boardColumnId })

describe('classifyBoardOrders', () => {
  it('usa la columna que decide el backend y sus reglas de arrastre', () => {
    const { groups, unclassified } = classifyBoardOrders(
      [order('T-1', 'REFUNDED'), order('T-2', 's4'), order('T-3', null), order('T-4', 'unknown')] as never, columns, statuses)
    expect(groups.get('s4')!.map(i => [i.id, i.locked])).toEqual([['T-2', false], ['T-3', false]])
    // Derived column: locked, with the operational status kept for the badge.
    expect(groups.get('REFUNDED')).toEqual([expect.objectContaining({ id: 'T-1', locked: true, status: expect.objectContaining({ name: 'CONCLUIDA' }) })])
    expect(unclassified.map(i => i.id)).toEqual(['T-4'])
  })
})
