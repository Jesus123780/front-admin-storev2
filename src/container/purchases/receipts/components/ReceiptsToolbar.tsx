'use client'

import type { GoodsReceiptsSummary, GoodsReceiptStatus } from 'npm-pkg-hook'
import {
  type ActiveFilterItem,
  FilterBar,
  FilterToggle,
  inferReportPreset,
  InputQuery,
  NewSelect,
  ReportDateRangePicker,
  type ReportDateRangeValue,
  reportPresetLabel,
  SegmentedControl,
  useDateFormatter
} from 'pkg-components'
import { useMemo } from 'react'

import {
  calendarDay,
  type ReceiptFilters,
  toCalendarDay
} from '../receipt-format'
import styles from '../receipts.module.css'

export type SupplierOption = { id: string, label: string }

type StatusValue = 'ALL' | GoodsReceiptStatus

interface ReceiptsToolbarProps {
  filters: ReceiptFilters
  searchInput: string
  onSearch: (value: string) => void
  onChange: (patch: Partial<ReceiptFilters>) => void
  onClear: () => void
  summary: GoodsReceiptsSummary | null
  /** null sin permiso para consultar terceros: se oculta el selector. */
  suppliers: { options: SupplierOption[], loading: boolean, selected: SupplierOption | null, onSearch: (query: string) => void, onSelect: (option: SupplierOption | null) => void } | null
  searching: boolean
  /** Consulta de la lista en curso (filtro, página u orden). */
  loading: boolean
  total: number | null
}

/**
 * Filtros de recepciones sobre `FilterBar`. Arriba el estado (vista con contadores) y «Por facturar»
 * (criterio independiente que se combina con el estado); abajo búsqueda, proveedor y periodo.
 * Sin periodo no se envían fechas: el selector muestra «Todas las fechas», igual que la consulta.
 */
export const ReceiptsToolbar = ({
  filters, searchInput, onSearch, onChange, onClear, summary, suppliers, searching, loading, total
}: ReceiptsToolbarProps) => {
  const { formatDate } = useDateFormatter()
  const range = useMemo<ReportDateRangeValue | null>(() => {
    const from = calendarDay(filters.from)
    const to = calendarDay(filters.to)
    return from !== null && to !== null ? { startDate: from, endDate: to, preset: 'custom' } : null
  }, [filters.from, filters.to])
  const count = (value: number | undefined) => summary ? value ?? 0 : null
  const reversedView = filters.status === 'REVERSED'

  const chips = useMemo<ActiveFilterItem[]>(() => {
    const items: ActiveFilterItem[] = []
    const term = filters.search.trim()
    if (term !== '') {items.push({ id: 'search', label: 'Búsqueda', value: term, onRemove: () => onSearch('') })}
    if (filters.supplierId && suppliers?.selected) {
      items.push({ id: 'supplier', label: 'Proveedor', value: suppliers.selected.label, onRemove: () => suppliers.onSelect(null) })
    }
    if (range) {
      const preset = inferReportPreset(range)
      const start = formatDate(filters.from ?? '')
      const end = formatDate(filters.to ?? '')
      const dates = start === end ? start : `${start} – ${end}`
      items.push({ id: 'date', label: 'Fecha', value: preset === 'custom' ? dates : reportPresetLabel(preset), onRemove: () => onChange({ from: null, to: null }) })
    }
    if (filters.pendingInvoice) {items.push({ id: 'pending', label: 'Unidades', value: 'por facturar', onRemove: () => onChange({ pendingInvoice: false }) })}
    return items
  }, [filters.from, filters.pendingInvoice, filters.search, filters.supplierId, filters.to, formatDate, onChange, onSearch, range, suppliers])

  return (
    <FilterBar
      activeFilters={chips}
      ariaLabel='Filtros de recepciones'
      fields={(
        <>
          {suppliers && (
            <div className={styles.supplierField}>
              <NewSelect<SupplierOption>
                ariaLabel='Proveedor'
                autoSelectDefault={false}
                clearable
                debounceMs={250}
                density='compact'
                emptyMessage='No hay proveedores con ese nombre.'
                getOptionLabel={option => option.label}
                getOptionValue={option => option.id}
                loading={suppliers.loading}
                name='receipts-supplier'
                onSearch={suppliers.onSearch}
                onValueChange={(value, option) => suppliers.onSelect(value && option ? option : null)}
                options={suppliers.options}
                placeholder='Todos los proveedores'
                preserveMissingValue
                selectedOption={suppliers.selected}
                // null y no '': con '' el selector cree tener valor y muestra la X sin selección.
                value={filters.supplierId ?? null}
              />
            </div>
          )}
          <div className={styles.periodField}>
            <ReportDateRangePicker
              density='compact'
              emptyLabel='Todas las fechas'
              label=''
              maxDate={new Date()}
              onChange={(next: ReportDateRangeValue) => onChange({ from: toCalendarDay(next.startDate), to: toCalendarDay(next.endDate) })}
              onClear={() => onChange({ from: null, to: null })}
              value={range}
            />
          </div>
        </>
      )}
      loading={loading}
      onClearAll={onClear}
      resultCount={total}
      search={(
        <InputQuery
          aria-label='Buscar recepciones por número, orden de compra o proveedor'
          autoComplete='off'
          dataForm={{ search: searchInput }}
          density='compact'
          handleChange={event => onSearch(event.target.value)}
          loading={searching}
          name='receipts-search'
          onKeyDown={event => { if (event.key === 'Escape' && searchInput) {onSearch('')} }}
          placeholder='Buscar recepción, orden o proveedor'
        />
      )}
      toggles={(
        <FilterToggle
          checked={filters.pendingInvoice}
          disabled={reversedView}
          disabledReason='Una recepción revertida no tiene unidades por facturar'
          label='Por facturar'
          onChange={checked => onChange({ pendingInvoice: checked })}
          tone='warning'
        />
      )}
      views={(
        <SegmentedControl<StatusValue>
          ariaLabel='Estado de la recepción'
          onChange={value => onChange({ status: value === 'ALL' ? null : value, ...(value === 'REVERSED' ? { pendingInvoice: false } : {}) })}
          options={[
            { value: 'ALL', label: 'Todas', count: count(summary?.total) },
            { value: 'POSTED', label: 'Registradas', count: count(summary?.posted), hint: 'Mercancía que entró al inventario' },
            { value: 'REVERSED', label: 'Revertidas', count: count(summary?.reversed), hint: 'Anuladas por error: retiraron el inventario y el asiento' }
          ]}
          value={filters.status ?? 'ALL'}
          variant='chips'
        />
      )}
    />
  )
}
