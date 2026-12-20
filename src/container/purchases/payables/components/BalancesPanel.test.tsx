import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { BalancesPanel } from './BalancesPanel'

jest.mock('npm-pkg-hook', () => ({
  useColorByLetters: () => ({ getCustomColors: () => ({ bgColor: '#eee', color: '#333', borderColor: '#ccc' }) }),
  useSupplierInvoices: () => ({ items: [], total: 0, loading: false, errorMessage: null, refetch: jest.fn() })
}))

const base = {
  filters: { search: '', bucket: null, page: 1 },
  onFilters: jest.fn(),
  items: [],
  total: 0,
  loading: false,
  refreshing: false,
  errorMessage: null,
  networkError: false,
  onRetry: jest.fn(),
  canPay: true,
  onPay: jest.fn(),
  onShowPayments: jest.fn()
}

describe('BalancesPanel: fallo frente a vacío', () => {
  it('una consulta fallida muestra el error con reintento y nunca «sin saldos»', () => {
    const onRetry = jest.fn()
    render(<BalancesPanel {...base} errorMessage='Failed to fetch' networkError onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con el servidor')
    expect(screen.queryByText('No tienes saldos pendientes con proveedores')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('una consulta exitosa sin filas muestra el estado vacío', () => {
    render(<BalancesPanel {...base} />)
    expect(screen.getByText('No tienes saldos pendientes con proveedores')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('con filtros activos el vacío sugiere cambiar la búsqueda', () => {
    render(<BalancesPanel {...base} filters={{ search: 'xyz', bucket: 'OVERDUE', page: 1 }} />)
    expect(screen.getByText('Ningún proveedor coincide con los filtros')).toBeTruthy()
  })
})
