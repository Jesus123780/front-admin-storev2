'use client'

import { Icon } from 'pkg-components'
import type { CSSProperties } from 'react'

import type {
  OrdersLayout,
  OrdersPreset,
  OrdersSort
} from '@/container/orders/types'

import styles from './styles.module.css'

export interface ColumnChip {
  id: string
  title: string
  count: number
  color: string | null
  financial: boolean
}

interface Props {
  search: string
  onSearch: (value: string) => void
  layout: OrdersLayout
  onLayout: (value: OrdersLayout) => void
  sort: OrdersSort
  onSort: (value: OrdersSort) => void
  preset: OrdersPreset
  onPreset: (value: Exclude<OrdersPreset, 'custom'>) => void
  onOpenDateFilter: () => void
  /** One chip per board column (same ids and counts as the board). */
  chips: ColumnChip[]
  selectedColumns: string[]
  onToggleColumn: (id: string) => void
  onClearColumns: () => void
  totalCount: number
  onRefresh: () => void
  refreshing: boolean
  /** Absent when the role cannot configure statuses. */
  onManageStatuses?: () => void
  /** Table filter (sales registered on a table). Hidden when the store has no tables. */
  tables?: Array<{ tableId: string, tableName: string }>
  tableId?: string
  onTable?: (tableId: string) => void
}

const periods: Array<{ value: Exclude<OrdersPreset, 'custom'>; label: string }> = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: '7days', label: '7 días' },
  { value: '30days', label: '30 días' }
]

export function OrdersToolbar ({
  search, onSearch, layout, onLayout, sort, onSort, preset, onPreset, onOpenDateFilter, tables, tableId, onTable,
  chips, selectedColumns, onToggleColumn, onClearColumns, totalCount, onRefresh, refreshing, onManageStatuses
}: Props) {
  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <div className={styles.segmented} role="group" aria-label="Vista">
          <button type="button" aria-pressed={layout === 'columns'} onClick={() => onLayout('columns')}>
            <Icon icon="IconGrid" size={15} color="currentColor" /> Tablero
          </button>
          <button type="button" aria-pressed={layout === 'list'} onClick={() => onLayout('list')}>
            <Icon icon="IconListBullet" size={15} color="currentColor" /> Lista
          </button>
        </div>

        <div className={styles.segmented} role="group" aria-label="Período">
          {periods.map(period => (
            <button key={period.value} type="button" aria-pressed={preset === period.value} onClick={() => onPreset(period.value)}>
              {period.label}
            </button>
          ))}
          <button type="button" aria-pressed={preset === 'custom'} onClick={onOpenDateFilter} aria-label="Rango personalizado">
            <Icon icon="IconCalendar" size={15} color="currentColor" />
            <span className={styles.hideNarrow}>Rango</span>
          </button>
        </div>

        <label className={styles.search}>
          <Icon icon="IconSearch" size={15} color="currentColor" />
          <span className={styles.srOnly}>Buscar por código de orden</span>
          <input type="search" value={search} onChange={event => onSearch(event.target.value)} placeholder="Buscar código" autoComplete="off" />
        </label>

        {(tables?.length ?? 0) > 0 && onTable !== undefined && (
          <label className={styles.sort}>
            <span className={styles.srOnly}>Filtrar por mesa</span>
            <select value={tableId ?? ''} onChange={event => onTable(event.target.value)}>
              <option value="">Todas las mesas</option>
              {tables?.map(table => <option key={table.tableId} value={table.tableId}>{table.tableName}</option>)}
            </select>
          </label>
        )}

        <label className={styles.sort}>
          <span className={styles.srOnly}>Ordenar</span>
          <select value={sort} onChange={event => onSort(event.target.value as OrdersSort)}>
            <option value="newest">Más recientes</option>
            <option value="oldest">Más antiguas</option>
            <option value="amount-desc">Mayor valor</option>
            <option value="amount-asc">Menor valor</option>
          </select>
        </label>

        <button type="button" className={styles.icon} onClick={onRefresh} disabled={refreshing} aria-label="Actualizar órdenes" title="Actualizar">
          <span className={refreshing ? styles.spin : undefined}><Icon icon="IconReload" size={16} color="currentColor" /></span>
        </button>
        {onManageStatuses && (
          <button type="button" className={styles.icon} onClick={onManageStatuses} aria-label="Configurar estados y flujo" title="Estados y flujo">
            <Icon icon="IconConfig" size={16} color="currentColor" />
          </button>
        )}
      </div>

      <div className={styles.chips} role="group" aria-label="Filtrar por columna">
        <button type="button" className={styles.chip} aria-pressed={selectedColumns.length === 0} onClick={onClearColumns}>
          Todas <span className={styles.count}>{totalCount}</span>
        </button>
        {chips.map(chip => (
          <button
            key={chip.id}
            type="button"
            className={styles.chip}
            data-financial={chip.financial}
            aria-pressed={selectedColumns.includes(chip.id)}
            onClick={() => onToggleColumn(chip.id)}
            style={{ '--chip-color': chip.color ?? 'var(--color-neutral-gray-silver)' } as CSSProperties}
          >
            <i aria-hidden="true" />{chip.title} <span className={styles.count}>{chip.count}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
