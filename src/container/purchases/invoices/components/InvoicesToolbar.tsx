'use client'

import {
  ActiveFilters, formatNumber, SearchBar, SegmentedControl
} from 'pkg-components'

import { SupplierCombobox } from '../../components/SupplierCombobox'
import styles from '../invoices.module.css'

export type InvoiceView = 'ALL' | 'OPEN' | 'OVERDUE' | 'DUE_SOON' | 'VOIDED'

const VIEW_OPTIONS: ReadonlyArray<{ value: InvoiceView, label: string, hint: string }> = [
  { value: 'ALL', label: 'Todas', hint: 'Todas las facturas' },
  { value: 'OPEN', label: 'Por pagar', hint: 'Registradas con saldo pendiente' },
  { value: 'OVERDUE', label: 'Vencidas', hint: 'Con saldo y vencimiento anterior a hoy' },
  { value: 'DUE_SOON', label: 'Próximas', hint: 'Con saldo y vencimiento en los próximos 7 días' },
  { value: 'VOIDED', label: 'Anuladas', hint: 'Facturas anuladas' }
]

interface InvoicesToolbarProps {
  search: string
  onSearch: (value: string) => void
  view: InvoiceView
  onView: (value: InvoiceView) => void
  supplierId: string | null
  onSupplier: (value: string | null) => void
  canFilterSupplier: boolean
  total: number
  loading: boolean
  /** Intervalo abierto desde la tendencia de compras (fecha contable). */
  accountingRange?: { from: string, to: string, label: string } | null
  onClearAccountingRange?: () => void
}

/**
 * Búsqueda y filtros de la tabla. Todo se resuelve en el servidor (búsqueda, estado, vencimiento, proveedor).
 * @param props
 * @returns Barra de herramientas.
 */
export const InvoicesToolbar = ({
  search, onSearch, view, onView, supplierId, onSupplier, canFilterSupplier, total, loading, accountingRange = null, onClearAccountingRange
}: InvoicesToolbarProps) => (
  <div aria-label='Filtros de facturas' className={styles.toolbar} role='search'>
    <div className={styles.toolbarRow}>
      <div className={styles.toolbarSearch}>
        <SearchBar
          ariaLabel='Buscar facturas'
          handleChange={value => onSearch(value)}
          loading={loading && Boolean(search)}
          maxLength={60}
          onClear={() => onSearch('')}
          placeholder='Buscar por proveedor, NIT, número o documento (FE-1001)'
          value={search}
        />
      </div>
      {canFilterSupplier && (
        <div className={styles.toolbarSupplier}>
          <SupplierCombobox allowAll compact name='invoices-supplier' onChange={id => onSupplier(id)} status={null} title='' value={supplierId} />
        </div>
      )}
    </div>
    <div className={styles.toolbarRow}>
      <SegmentedControl<InvoiceView>
        ariaLabel='Estado de la factura'
        className={styles.toolbarChips}
        onChange={onView}
        options={VIEW_OPTIONS}
        value={view}
        variant='chips'
      />
      {accountingRange && (
        <ActiveFilters
          ariaLabel='Filtro desde la tendencia de compras'
          items={[{ id: 'accounting', label: 'Fecha contable', value: accountingRange.label, onRemove: onClearAccountingRange }]}
        />
      )}
      <span aria-live='polite' className={styles.toolbarCount}>{formatNumber(total)} {total === 1 ? 'factura' : 'facturas'}</span>
    </div>
  </div>
)
