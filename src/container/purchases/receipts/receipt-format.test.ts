import {
  calendarDay,
  EMPTY_FILTERS,
  hasActiveFilters,
  pendingLabel,
  RECEIPT_BILLING,
  toCalendarDay
} from './receipt-format'

describe('formato de recepciones', () => {
  it('la fecha contable se interpreta como día local, sin corrimiento por UTC', () => {
    const date = calendarDay('2026-12-01')
    expect(date?.getDate()).toBe(1)
    expect(date?.getMonth()).toBe(11)
    expect(toCalendarDay(date as Date)).toBe('2026-12-01')
    expect(calendarDay('2026-12')).toBeNull()
    expect(calendarDay(null)).toBeNull()
  })

  it('el estado no cuenta como filtro activo; búsqueda, proveedor, fechas y pendientes sí', () => {
    expect(hasActiveFilters({ ...EMPTY_FILTERS, status: 'REVERSED' })).toBe(false)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, search: '  ' })).toBe(false)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, search: '12' })).toBe(true)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, supplierId: 'x' })).toBe(true)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, to: '2026-12-01' })).toBe(true)
    expect(hasActiveFilters({ ...EMPTY_FILTERS, pendingInvoice: true })).toBe(true)
  })

  it('pendiente legible y facturación sin etiqueta cuando no aplica', () => {
    expect(pendingLabel(0, 5)).toBe('Sin pendientes')
    expect(pendingLabel(5, 5)).toBe('5 por facturar')
    expect(pendingLabel(2, 5)).toBe('2 de 5 por facturar')
    expect(RECEIPT_BILLING.NOT_APPLICABLE).toBeNull()
    expect(RECEIPT_BILLING.PARTIALLY_INVOICED?.label).toBe('Facturación parcial')
  })
})
