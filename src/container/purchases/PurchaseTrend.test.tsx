import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { PurchaseTrend, type PurchaseTrendData } from './PurchaseTrend'

jest.mock('./components/SupplierCombobox', () => ({
  SupplierCombobox: ({ value }: { value: string | null }) => <span data-testid='supplier-combobox'>{value ?? 'todos'}</span>
}))

const day = (date: string, purchases = '0.00', credits = '0.00') => ({ date, purchases, credits, net: (Number(purchases) - Number(credits)).toFixed(2) })

const data = (items: PurchaseTrendData['items'], extra: Partial<PurchaseTrendData> = {}): PurchaseTrendData => ({
  items, total: '0.00', purchases: '0.00', credits: '0.00', loading: false, errorMessage: null, refetch: jest.fn(), ...extra
})

const EMPTY = data([day('2026-12-01'), day('2026-12-02')])
const WITH_DATA = data([day('2026-12-01', '100.00'), day('2026-12-02', '0.00', '30.00')], { total: '70.00', purchases: '100.00', credits: '30.00' })

const setup = (props: Partial<React.ComponentProps<typeof PurchaseTrend>> = {}) => {
  const handlers = { onRangeChange: jest.fn(), onSupplierChange: jest.fn(), onRegisterPurchase: jest.fn(), onExplore: jest.fn() }
  render(
    <PurchaseTrend
      canFilterSupplier
      previous={null}
      range={{ from: '2026-12-01', to: '2026-12-19', preset: 'thisMonth' }}
      storeHasPurchases
      supplier={null}
      today='2026-12-19'
      trend={EMPTY}
      {...handlers}
      {...props}
    />
  )
  return handlers
}

const reasonOf = () => document.querySelector('[data-reason]')?.getAttribute('data-reason')

describe('PurchaseTrend: estados vacíos contextuales', () => {
  it('comercio sin compras: ofrece registrar la primera compra solo con permiso', () => {
    const { onRegisterPurchase } = setup({ storeHasPurchases: false })
    expect(reasonOf()).toBe('no-purchases')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar primera compra' }))
    expect(onRegisterPurchase).toHaveBeenCalled()
  })

  it('comercio sin compras y sin permiso de registrar: no hay acción', () => {
    setup({ storeHasPurchases: false, onRegisterPurchase: undefined })
    expect(reasonOf()).toBe('no-purchases')
    expect(screen.queryByRole('button', { name: 'Registrar primera compra' })).not.toBeInTheDocument()
  })

  it('periodo sin movimientos: sugiere un periodo más amplio con su preset', () => {
    const { onRangeChange } = setup()
    expect(reasonOf()).toBe('period')
    fireEvent.click(screen.getByRole('button', { name: 'Ver últimos 3 meses' }))
    expect(onRangeChange).toHaveBeenCalledWith(expect.objectContaining({ preset: 'last3Months', to: '2026-12-19' }))
  })

  it('proveedor sin resultados: muestra el filtro activo y permite volver a todos', () => {
    const { onSupplierChange } = setup({ supplier: { id: 's1', name: 'Distribuidora Sur' } })
    expect(reasonOf()).toBe('supplier')
    expect(screen.getByText('Distribuidora Sur no tiene compras en este periodo')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Filtros activos' })).toHaveTextContent('Distribuidora Sur')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todos los proveedores' }))
    expect(onSupplierChange).toHaveBeenCalledWith(null)
  })

  it('error: alerta con reintento y sin cifras', () => {
    const refetch = jest.fn()
    setup({ trend: data([], { errorMessage: 'Failed to fetch', refetch }) })
    expect(reasonOf()).toBe('error')
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo consultar la tendencia de compras')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
    expect(screen.queryByText('Compras netas del periodo')).not.toBeInTheDocument()
  })

  it('limpiar filtros restaura el periodo predeterminado y quita el proveedor', () => {
    const { onRangeChange, onSupplierChange } = setup({ range: { from: '2026-09-19', to: '2026-12-19', preset: 'last3Months' }, supplier: { id: 's1', name: 'Sur' } })
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(onRangeChange).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-19', preset: 'thisMonth' })
    expect(onSupplierChange).toHaveBeenCalledWith(null)
  })
})

describe('PurchaseTrend: con datos', () => {
  it('neto, brutas y notas crédito; compara solo con base fiable', () => {
    setup({
      trend: WITH_DATA,
      previous: { from: '2026-11-12', to: '2026-11-30', data: data([day('2026-11-20', '50.00')], { total: '50.00', purchases: '50.00' }) }
    })
    expect(reasonOf()).toBeUndefined()
    expect(screen.getByText('Compras netas del periodo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Compras brutas/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Notas crédito/ })).toBeInTheDocument()
    expect(screen.getByText(/\+40 % vs\./)).toBeInTheDocument()
  })

  it('sin movimientos en el periodo anterior no inventa una variación', () => {
    setup({ trend: WITH_DATA, previous: { from: '2026-11-12', to: '2026-11-30', data: EMPTY } })
    expect(screen.queryByText(/% vs\./)).not.toBeInTheDocument()
    expect(screen.getByText('Sin base en el periodo anterior para comparar')).toBeInTheDocument()
  })

  it('Enter sobre un punto con facturas abre sus documentos', () => {
    const { onExplore } = setup({ trend: WITH_DATA })
    const plot = screen.getByRole('group', { name: /Enter para abrir su detalle/ })
    fireEvent.keyDown(plot, { key: 'Home' })
    fireEvent.keyDown(plot, { key: 'Enter' })
    expect(onExplore).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-01' }, expect.any(String))
  })
})
