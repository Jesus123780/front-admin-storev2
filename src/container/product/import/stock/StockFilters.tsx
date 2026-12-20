'use client'

import {
  InputQuery, SegmentedControl, Text
} from 'pkg-components'

import {
 CompactSelect, type Option, productsText 
} from '../shared'
import type { StateFilter } from './model'
import stock from './stock.module.css'

const ALL = '__all__'

interface StockFiltersProps {
  query: string
  supplier: string
  category: string
  stateFilter: StateFilter
  suppliers: readonly string[]
  categories: readonly string[]
  /** Conteos de estado del servidor; null mientras se consultan. */
  pendingRows: number | null
  blockedRows: number | null
  total: number
  loading: boolean
  narrowed: boolean
  onQuery: (value: string) => void
  onSupplier: (value: string) => void
  onCategory: (value: string) => void
  onState: (value: StateFilter) => void
  onClear: () => void
}

/** Barra de filtros compacta: búsqueda, proveedor, categoría, estado y resultado. */
export const StockFilters = ({
  query, supplier, category, stateFilter, suppliers, categories, pendingRows, blockedRows, total, loading, narrowed,
  onQuery, onSupplier, onCategory, onState, onClear
}: StockFiltersProps) => {
  const supplierOptions: Option[] = [{ value: ALL, label: 'Todos los proveedores' }, ...suppliers.map(name => ({ value: name, label: name }))]
  const categoryOptions: Option[] = [{ value: ALL, label: 'Todas las categorías' }, ...categories.map(name => ({ value: name, label: name }))]
  return (
    <div aria-label='Filtrar productos' className={stock.filters} role='search'>
      <div className={stock.filterSearch}>
        <InputQuery
          aria-label='Buscar producto por nombre, código o referencia'
          dataForm={{ search: query }}
          handleChange={event => onQuery(event.target.value)}
          placeholder='Buscar producto, código o referencia'
        />
      </div>
      {suppliers.length > 0 && (
        <div className={stock.filterSelect}>
          <CompactSelect label='Filtrar por proveedor' options={supplierOptions} value={supplier || ALL} onChange={value => onSupplier(value === ALL ? '' : value)} />
        </div>
      )}
      {categories.length > 0 && (
        <div className={stock.filterSelect}>
          <CompactSelect label='Filtrar por categoría' options={categoryOptions} value={category || ALL} onChange={value => onCategory(value === ALL ? '' : value)} />
        </div>
      )}
      <SegmentedControl<StateFilter>
        ariaLabel='Filtrar por estado'
        className={stock.stateFilter}
        options={[
          { value: 'ALL', label: 'Todos' },
          { value: 'NEEDS_DECISION', label: 'Falta información', count: pendingRows, hint: 'Productos que esperan una decisión o su factura de compra' },
          { value: 'BLOCKED', label: 'Por corregir', count: blockedRows, hint: 'Productos con datos que hay que corregir u omitir' }
        ]}
        value={stateFilter}
        variant='chips'
        onChange={onState}
      />
      <span className={stock.filterResult}>
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>{loading ? 'Cargando…' : productsText(total)}</Text>
        {narrowed && <button className={stock.linkButton} type='button' onClick={onClear}>Limpiar filtros</button>}
      </span>
    </div>
  )
}
