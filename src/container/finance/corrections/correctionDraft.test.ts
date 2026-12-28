import {
  contentChanged, contentDraft, correctionDrawer, draftProblem, editStateOf
} from './correctionDraft'
import type { CorrectionSale } from './types'

const sale = {
  saleReference: 'T-1', discountType: 'PERCENT', discountValue: 10, sessionId: 's-1', ownSessions: [{ id: 's-1', registerName: 'Caja 1' }],
  lines: [{ lineId: 'a', productId: 'p1', name: 'Pan', quantity: 3, free: false, unitPrice: 5000, extras: [{ extraId: 'x', name: 'Queso', quantity: 2, unitPrice: 1000 }] }, { lineId: 'b', productId: 'p2', name: 'Café', quantity: 1, free: true, unitPrice: 2000, extras: [] }]
} as unknown as CorrectionSale

describe('borrador de una corrección', () => {
  it('sin tocar nada no hay cambios', () => { expect(contentChanged(sale, editStateOf(sale))).toBe(false) })
  it('cada línea original queda en kept o en removed, y lo nuevo en added', () => {
    const state = editStateOf(sale)
    state.lines[0] = { ...state.lines[0], quantity: 2, removed: 'DAMAGED', extras: [{ ...state.lines[0].extras[0], quantity: 0 }] }
    state.lines[1] = { ...state.lines[1], quantity: 0 }
    state.lines.push({ key: 'n', lineId: null, productId: 'p3', name: 'Jugo', unitPrice: 4000, sold: 0, quantity: 2, free: false, extras: [], removed: 'RESTOCK' })
    expect(contentDraft({ ...state, discountValue: '' }, 'UP')).toEqual({
      kind: 'CONTENT', discount: null, rounding: 'UP', externalReference: null,
      kept: [{ lineId: 'a', quantity: 2, free: false, extras: [], removed: 'DAMAGED' }], removed: [{ lineId: 'b', removed: 'RESTOCK' }], added: [{ productId: 'p3', quantity: 2, free: false, extras: [] }]
    })
    expect(contentChanged(sale, state)).toBe(true)
  })
  it('avisa si queda vacía o el porcentaje pasa de 100', () => {
    const state = editStateOf(sale)
    expect(draftProblem({ ...state, lines: state.lines.map(line => ({ ...line, quantity: 0 })) })).toMatch(/Cancelar venta/)
    expect(draftProblem({ ...state, discountValue: '101' })).toMatch(/100 %/)
    expect(draftProblem(state)).toBeNull()
  })
  it('usa la caja de la venta si es propia; si no, la única abierta o la elegida', () => {
    expect(correctionDrawer(sale, 'otra')).toBe('s-1')
    const closed = { ...sale, sessionId: 'vieja' }
    expect(correctionDrawer(closed, null)).toBe('s-1')
    const two = { ...closed, ownSessions: [...sale.ownSessions, { id: 's-2', registerName: 'Caja 2' }] }
    expect(correctionDrawer(two, null)).toBeNull(); expect(correctionDrawer(two, 's-2')).toBe('s-2'); expect(correctionDrawer(two, 'ajena')).toBeNull()
  })
})
