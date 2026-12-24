'use client'

import {
  type ActiveFilterItem,
  FilterBar,
  FilterToggle,
  InputQuery,
  LayoutSwitcher,
  NewSelect,
  SegmentedControl
} from 'pkg-components'
import { forwardRef, useMemo } from 'react'

import type { InventorySummary, StockFilterValue } from './ProductListKpis'
import styles from './styles.module.css'

export type ListLayout = 'table' | 'cards'

type CategoryOption = { id: string, label: string }

interface ProductListToolbarProps {
  searchDraft: string
  onSearch: (value: string) => void
  /** Escribiendo (antes del debounce) o revalidando la página. */
  searching: boolean
  category: string
  categories: CategoryOption[]
  onCategory: (value: string) => void
  status: StockFilterValue
  onStatus: (value: StockFilterValue) => void
  taxUnclassified: boolean
  onTaxUnclassified: (value: boolean) => void
  /** Conteos por estado (servidor); sin el filtro de estado aplicado. */
  summary: InventorySummary | null
  /** Con productos eliminados no hay control de stock: sin chips de estado. */
  showStatus: boolean
  layout: ListLayout
  onLayout: (value: ListLayout) => void
  total: number | null
  loading: boolean
  onClear: () => void
}

const STATUS_LABEL: Record<Exclude<StockFilterValue, ''>, string> = {
  MANAGED: 'Con control',
  AVAILABLE: 'Disponibles',
  LOW_STOCK: 'Stock bajo',
  OUT_OF_STOCK: 'Agotados',
  OVERSTOCK: 'Sobre stock',
  UNMANAGED: 'Sin control'
}

const LAYOUT_OPTIONS: Array<{ value: ListLayout, label: string, icon: string }> = [
  { value: 'table', label: 'Tabla', icon: 'IconListBullet' },
  { value: 'cards', label: 'Tarjetas', icon: 'IconGrid' }
]

/**
 * Filtros del listado de productos sobre `FilterBar`: estado como vista con conteos del servidor,
 * búsqueda, categoría, «Sin categoría fiscal» como criterio independiente y la vista Tabla/Tarjetas.
 */
export const ProductListToolbar = forwardRef<HTMLDivElement, ProductListToolbarProps>(({
  searchDraft, onSearch, searching, category, categories, onCategory, status, onStatus, taxUnclassified,
  onTaxUnclassified, summary, showStatus, layout, onLayout, total, loading, onClear
}, ref) => {
  const selectedCategory = categories.find(option => option.id === category) ?? null
  const count = (value: number | undefined) => summary ? value ?? 0 : null

  const chips = useMemo<ActiveFilterItem[]>(() => {
    const items: ActiveFilterItem[] = []
    const term = searchDraft.trim()
    if (term !== '') {items.push({ id: 'search', label: 'Búsqueda', value: term, onRemove: () => onSearch('') })}
    if (selectedCategory) {items.push({ id: 'category', label: 'Categoría', value: selectedCategory.label, onRemove: () => onCategory('') })}
    if (status) {items.push({ id: 'status', label: 'Estado', value: STATUS_LABEL[status], onRemove: () => onStatus('') })}
    if (taxUnclassified) {items.push({ id: 'tax', label: 'Fiscal', value: 'sin categoría fiscal', onRemove: () => onTaxUnclassified(false) })}
    return items
  }, [onCategory, onSearch, onStatus, onTaxUnclassified, searchDraft, selectedCategory, status, taxUnclassified])

  return (
    <div className={styles.toolbar} ref={ref}>
      <FilterBar
        actions={(
          <LayoutSwitcher<ListLayout>
            appearance='segmented'
            ariaLabel='Vista del listado'
            layout={layout}
            options={LAYOUT_OPTIONS}
            setLayout={onLayout}
            size='sm'
          />
        )}
        activeFilters={chips}
        ariaLabel='Filtros de productos'
        fields={(
          <>
            <div className={styles.category_field}>
              <NewSelect<CategoryOption>
                ariaLabel='Categoría'
                autoSelectDefault={false}
                clearable
                density='compact'
                emptyMessage='No hay categorías con ese nombre.'
                getOptionLabel={option => option.label}
                getOptionValue={option => option.id}
                name='products-category'
                onValueChange={value => onCategory(value ? String(value) : '')}
                options={categories}
                placeholder='Todas las categorías'
                selectedOption={selectedCategory}
                // null y no '': con '' el selector cree tener valor y muestra la X sin selección.
                value={category || null}
              />
            </div>
            <FilterToggle
              checked={taxUnclassified}
              label='Sin categoría fiscal'
              onChange={onTaxUnclassified}
              tone='neutral'
            />
          </>
        )}
        layout='stacked'
        loading={loading}
        onClearAll={onClear}
        resultCount={total}
        resultLabel={value => value === 1 ? 'producto' : 'productos'}
        searchFirstWhenNarrow
        search={(
          <InputQuery
            aria-label='Buscar productos por nombre, código de barras o SKU'
            autoComplete='off'
            dataForm={{ search: searchDraft }}
            density='compact'
            handleChange={event => onSearch(event.target.value)}
            loading={searching}
            name='products-search'
            onKeyDown={event => { if (event.key === 'Escape' && searchDraft) {onSearch('')} }}
            placeholder='Buscar por nombre o código…'
          />
        )}
        views={showStatus
          ? (
            <SegmentedControl<StockFilterValue>
              ariaLabel='Estado de inventario'
              onChange={onStatus}
              options={[
                { value: '', label: 'Todos', count: count(summary?.total) },
                { value: 'AVAILABLE', label: STATUS_LABEL.AVAILABLE, count: count(summary?.available), hint: 'Por encima del mínimo' },
                { value: 'LOW_STOCK', label: STATUS_LABEL.LOW_STOCK, count: count(summary?.lowStock), hint: 'En o bajo el mínimo' },
                { value: 'OUT_OF_STOCK', label: STATUS_LABEL.OUT_OF_STOCK, count: count(summary?.outOfStock), hint: 'Sin unidades vendibles' },
                { value: 'OVERSTOCK', label: STATUS_LABEL.OVERSTOCK, count: count(summary?.overStock), hint: 'Por encima del máximo' },
                { value: 'UNMANAGED', label: STATUS_LABEL.UNMANAGED, count: count(summary?.unmanaged), hint: 'No llevan inventario' }
              ]}
              value={status}
              variant='underline'
            />
            )
          : undefined}
      />
    </div>
  )
})

ProductListToolbar.displayName = 'ProductListToolbar'
