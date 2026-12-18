'use client'

import {
  Button,
  InputQuery,
  LayoutSwitcher,
  NewSelect,
  ReportDateRangePicker,
  type ReportDateRangeValue
} from 'pkg-components'
import type { CSSProperties } from 'react'

import type {
  OrdersLayout,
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
  /** A search is pending (debounce) or being queried: the magnifier becomes a spinner. */
  searching?: boolean
  layout: OrdersLayout
  onLayout: (value: OrdersLayout) => void
  sort: OrdersSort
  onSort: (value: OrdersSort) => void
  /** Period shown by the date picker (local calendar dates). */
  period: ReportDateRangeValue
  onPeriod: (value: ReportDateRangeValue) => void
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

const sortOptions: Array<{ value: OrdersSort; name: string }> = [
  { value: 'manual', name: 'Orden de cada etapa' },
  { value: 'newest', name: 'Más recientes' },
  { value: 'oldest', name: 'Más antiguas' },
  { value: 'amount-desc', name: 'Mayor valor' },
  { value: 'amount-asc', name: 'Menor valor' }
]

type SelectEvent = { target?: { value?: unknown } }

export function OrdersToolbar ({
  search, onSearch, searching = false, layout, onLayout, sort, onSort, period, onPeriod, tables, tableId, onTable,
  chips, selectedColumns, onToggleColumn, onClearColumns, totalCount, onRefresh, refreshing, onManageStatuses
}: Props) {
  const tableOptions = [{ tableId: '', tableName: 'Todas las mesas' }, ...(tables ?? [])]

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <div className={styles.layout}>
          <LayoutSwitcher ariaLabel="Vista" layout={layout} setLayout={onLayout} size="sm" />
        </div>

        <div className={styles.period}>
          <ReportDateRangePicker label="" maxDate={new Date()} onChange={onPeriod} value={period} />
        </div>

        <InputQuery
          aria-busy={searching}
          aria-label="Buscar orden por código"
          className={searching ? `${styles.search} ${styles.searching}` : styles.search}
          dataForm={{ search }}
          handleChange={event => onSearch(event.target.value)}
          placeholder="Buscar código"
        />
        <span className={styles.srOnly} role="status">{searching ? 'Buscando órdenes…' : ''}</span>

        <div className={styles.filters}>
        {(tables?.length ?? 0) > 0 && onTable !== undefined && (
          <div className={styles.select}>
            <NewSelect
              id="orders-table-filter"
              name="tableId"
              optionName="tableName"
              options={tableOptions}
              title="Mesa"
              value={tableId ?? ''}
              getOptionValue={option => String((option as { tableId: string }).tableId)}
              onChange={(event: SelectEvent) => onTable(String(event?.target?.value ?? ''))}
            />
          </div>
        )}

        <div className={styles.select}>
          <NewSelect
            id="orders-sort"
            name="sort"
            optionName="name"
            options={sortOptions}
            title="Ordenar"
            value={sort}
            getOptionValue={option => (option as { value: string }).value}
            onChange={(event: SelectEvent) => {
              const value = String(event?.target?.value ?? '')
              if (sortOptions.some(option => option.value === value)) { onSort(value as OrdersSort) }
            }}
          />
        </div>

        </div>

        <div className={styles.actions}>
          <Button
          aria-busy={refreshing}
          aria-label="Actualizar órdenes"
          iconName="IconReload"
          iconSize={20}
          styles={{ justifyContent: 'center' }}
          loading={refreshing}
          onClick={() => { if (!refreshing) { onRefresh() } }}
          title="Actualizar"
          type="button"
        />
        {onManageStatuses && (
          <Button
            aria-label="Configurar estados y flujo"
            iconName="IconConfig"
            iconSize={20}
            styles={{ justifyContent: 'center' }}
            onClick={onManageStatuses}
            title="Estados y flujo"
            type="button"
          />
        )}
        </div>
      </div>

      <div className={styles.chips} role="group" aria-label="Filtrar pedidos">
        <button type="button" className={styles.chip} aria-pressed={selectedColumns.length === 0} onClick={onClearColumns}>
          Todos <span className={styles.count}>{totalCount}</span>
        </button>
        {/* Two filter families, as on the board: the store's stages and the system's financial lanes. */}
        {[
          { key: 'stages', label: 'Seguimiento', list: chips.filter(chip => !chip.financial) },
          { key: 'money', label: 'Situación financiera', list: chips.filter(chip => chip.financial) }
        ].filter(family => family.list.length > 0).map(family => (
          <div key={family.key} className={styles.chipFamily} data-family={family.key} role="group" aria-label={`Filtrar por ${family.label.toLowerCase()}`}>
            <span className={styles.chipFamilyLabel} aria-hidden="true">{family.label}</span>
            {family.list.map(chip => (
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
        ))}
      </div>
    </div>
  )
}
