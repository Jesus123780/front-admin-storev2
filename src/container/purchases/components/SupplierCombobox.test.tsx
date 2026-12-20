import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { SupplierCombobox } from './SupplierCombobox'

const andina = { id: 's1', name: 'Distribuidora Andina', tradeName: null, docType: 'NIT', docNumber: '800197268', dv: '1', paymentTermDays: 30 }
const lacteos = { id: 's2', name: 'Lácteos del Valle', tradeName: null, docType: 'CC', docNumber: '1020', dv: null, paymentTermDays: 0 }
let mockItems = [andina]
const mockCounts = jest.fn((ids: string[], skip: boolean) => ({ counts: skip ? new Map() : new Map([['s1', 3], ['s2', 0]]), loading: false }))

jest.mock('npm-pkg-hook', () => ({
  useThirdParties: () => ({ items: mockItems, loading: false, errorMessage: null }),
  useThirdParty: (id: string | null) => ({ thirdParty: id === 's2' ? lacteos : null, loading: false }),
  useSupplierProductCounts: (ids: string[], skip: boolean) => mockCounts(ids, skip)
}))
jest.mock('pkg-components', () => ({
  HighlightMatch: ({ text, query }: { text: string, query: string }) => <span data-query={query}>{text}</span>,
  NewSelect: ({ options, renderOption, getOptionValue, onSearch, action, actionLabel, onAction }: {
    options: unknown[], renderOption: (option: unknown) => React.ReactNode, getOptionValue: (option: unknown) => string,
    onSearch: (query: string) => void, action?: boolean, actionLabel?: (query: string) => string, onAction?: (query: string) => void
  }) => {
    const [query, setQuery] = React.useState('')
    return (
      <div>
        <input aria-label='Proveedor' onChange={event => { setQuery(event.target.value); onSearch(event.target.value) }} value={query} />
        <ul>{options.map(option => <li key={getOptionValue(option)} role='option' aria-selected={false}>{renderOption(option)}</li>)}</ul>
        {action && query && <button onClick={() => onAction?.(query)} type='button'>{actionLabel?.(query)}</button>}
      </div>
    )
  }
}))

beforeEach(() => {
  mockItems = [andina]
  mockCounts.mockClear()
})

describe('SupplierCombobox', () => {
  it('muestra el documento y los productos asociados, y pide los conteos solo si se solicitan', () => {
    const { rerender } = render(<SupplierCombobox onChange={jest.fn()} value={null} />)
    expect(mockCounts).toHaveBeenLastCalledWith(['s1'], true)
    expect(screen.queryByText(/productos asociados/)).toBeNull()
    rerender(<SupplierCombobox onChange={jest.fn()} showProductCounts value={null} />)
    expect(mockCounts).toHaveBeenLastCalledWith(['s1'], false)
    expect(screen.getByRole('option')).toHaveTextContent('NIT 800197268-1')
    expect(screen.getByRole('option')).toHaveTextContent('3 productos asociados')
  })

  it('fija arriba el seleccionado fuera de la página solo sin búsqueda; al buscar no aparece si no coincide', () => {
    render(<SupplierCombobox onChange={jest.fn()} showProductCounts value='s2' />)
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
      expect.stringContaining('Lácteos del Valle'), expect.stringContaining('Distribuidora Andina')
    ])
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'andina' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option')).toHaveTextContent('Distribuidora Andina')
    expect(screen.getByText('Distribuidora Andina')).toHaveAttribute('data-query', 'andina')
  })

  it('ofrece crear el proveedor escrito solo cuando hay acción de alta', () => {
    const onCreate = jest.fn()
    const { rerender } = render(<SupplierCombobox onChange={jest.fn()} value={null} />)
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Nuevo' } })
    expect(screen.queryByRole('button', { name: /Crear proveedor/ })).toBeNull()
    rerender(<SupplierCombobox onChange={jest.fn()} onCreate={onCreate} value={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear proveedor «Nuevo»' }))
    expect(onCreate).toHaveBeenCalledWith('Nuevo')
  })
})
