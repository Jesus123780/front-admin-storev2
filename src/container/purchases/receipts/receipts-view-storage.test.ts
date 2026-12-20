import { parseReceiptsView } from './receipts-view-storage'

const saved = (data: unknown) => JSON.stringify(data)

it('restaura filtros, proveedor, orden y página válidos', () => {
  const view = parseReceiptsView(saved({
    filters: { status: 'POSTED', search: ' OC 12 ', supplierId: 's1', from: '2026-12-01', to: '2026-12-19', pendingInvoice: true },
    supplier: { id: 's1', label: 'Distribuidora Sur' },
    sort: { sort: 'COST', direction: 'ASC' },
    page: 3
  }))
  expect(view).toEqual({
    filters: { status: 'POSTED', search: 'OC 12', supplierId: 's1', from: '2026-12-01', to: '2026-12-19', pendingInvoice: true },
    supplier: { id: 's1', label: 'Distribuidora Sur' },
    sort: { sort: 'COST', direction: 'ASC' },
    page: 3
  })
})

it('descarta datos inválidos sin romper la vista', () => {
  expect(parseReceiptsView(null)).toBeNull()
  expect(parseReceiptsView('{no json')).toBeNull()
  const view = parseReceiptsView(saved({
    filters: { status: 'OTRO', from: '2026-12-19', to: '2026-12-01', supplierId: 's1' },
    supplier: { id: 's2', label: 'Otro' },
    sort: { sort: 'DROP', direction: 'x' },
    page: -2
  }))
  expect(view?.filters).toEqual({ status: null, search: '', supplierId: null, from: null, to: null, pendingInvoice: false })
  expect(view?.supplier).toBeNull()
  expect(view?.sort).toEqual({ sort: 'NUMBER', direction: 'DESC' })
  expect(view?.page).toBe(1)
})

it('una vista de revertidas no restaura «Por facturar» (regla del backend)', () => {
  expect(parseReceiptsView(saved({ filters: { status: 'REVERSED', pendingInvoice: true } }))?.filters.pendingInvoice).toBe(false)
})
