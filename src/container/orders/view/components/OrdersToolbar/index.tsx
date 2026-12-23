'use client'

import {
  Button,
  Icon,
  InputQuery,
  LateralModal,
  LayoutSwitcher,
  NewSelect,
  ReportDateRangePicker,
  type ReportDateRangeValue
} from 'pkg-components'
import {
  type CSSProperties, type ReactNode, useEffect, useRef, useState
} from 'react'

import type {
  OrdersLayout,
  OrdersSort
} from '@/container/orders/types'

import { useCompactWidth, useScrollEdges } from '../../hooks/useCompactWidth'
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

const sameDay = (a: Date, b: Date): boolean => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

interface ChipFamilyProps {
  family: 'stages' | 'money'
  label: string
  list: ColumnChip[]
  /** Chip placed before the family's own (phones: «Todos» leads the first row). */
  leading?: ReactNode
  selectedColumns: string[]
  onToggleColumn: (id: string) => void
}

/**
 * One filter family. On phones its chips are a single row that scrolls sideways under a fixed
 * label: the hidden sides are tracked so the row can show, and offer, that there is more (never a
 * chip cut without a cue). On wide bars the scroller adds no box (`display: contents`).
 */
function ChipFamily ({ family, label, list, leading, selectedColumns, onToggleColumn }: ChipFamilyProps) {
  const [ref, edges] = useScrollEdges<HTMLDivElement>()

  return (
    <div className={styles.chipFamily} data-family={family} role="group" aria-label={`Filtrar por ${label.toLowerCase()}`}>
      <span className={styles.chipFamilyLabel} aria-hidden="true">{label}</span>
      <div ref={ref} className={styles.chipScroll} data-start={edges.start} data-end={edges.end}>
      {leading}
      {list.map(chip => (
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
      {/* Pointer shortcut only: with a keyboard, focusing a chip already scrolls it into view. */}
      <button
        type="button"
        className={styles.chipMore}
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => { ref.current?.scrollBy({ left: ref.current.clientWidth * 0.7, behavior: 'smooth' }) }}
      >
        <Icon icon="IconArrowRight" size={14} color="currentColor" />
      </button>
      </div>
    </div>
  )
}

export function OrdersToolbar ({
  search, onSearch, searching = false, layout, onLayout, sort, onSort, period, onPeriod, tables, tableId, onTable,
  chips, selectedColumns, onToggleColumn, onClearColumns, totalCount, onRefresh, refreshing, onManageStatuses
}: Props) {
  const tableOptions = [{ tableId: '', tableName: 'Todas las mesas' }, ...(tables ?? [])]
  const hasTables = (tables?.length ?? 0) > 0 && onTable !== undefined
  // Phone composition: table and sort move into a bottom sheet; the bar keeps the frequent actions.
  const [rootRef, compact] = useCompactWidth<HTMLDivElement>()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filtersButton = useRef<HTMLSpanElement>(null)
  useEffect(() => { if (!compact) { setFiltersOpen(false) } }, [compact])
  const closeFilters = (): void => {
    setFiltersOpen(false)
    filtersButton.current?.querySelector('button')?.focus()
  }
  const activeFilters = (hasTables && (tableId ?? '') !== '' ? 1 : 0) + (sort !== 'manual' ? 1 : 0)
  const families = [
    { key: 'stages' as const, label: 'Seguimiento', list: chips.filter(chip => !chip.financial) },
    { key: 'money' as const, label: 'Situación financiera', list: chips.filter(chip => chip.financial) }
  ].filter(family => family.list.length > 0)

  const allChip = (
    <button type="button" className={styles.chip} aria-pressed={selectedColumns.length === 0} onClick={onClearColumns}>
      Todos <span className={styles.count}>{totalCount}</span>
    </button>
  )
  const leadsFirstFamily = compact && families.length > 0

  /** Table and sort selects: inline on wide bars, inside the sheet on phones (one instance at a time). */
  const fields = (
    <>
      {hasTables && (
        <div className={styles.select}>
          <NewSelect
            id="orders-table-filter"
            name="tableId"
            optionName="tableName"
            options={tableOptions}
            title="Mesa"
            value={tableId ?? ''}
            floatingList={compact}
            getOptionValue={option => String((option as { tableId: string }).tableId)}
            onChange={(event: SelectEvent) => onTable?.(String(event?.target?.value ?? ''))}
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
          floatingList={compact}
          getOptionValue={option => (option as { value: string }).value}
          onChange={(event: SelectEvent) => {
            const value = String(event?.target?.value ?? '')
            if (sortOptions.some(option => option.value === value)) { onSort(value as OrdersSort) }
          }}
        />
      </div>
    </>
  )

  return (
    <div ref={rootRef} className={styles.root} data-compact={compact}>
      <div className={styles.bar}>
        <div className={styles.layout}>
          <LayoutSwitcher appearance="segmented" ariaLabel="Vista" layout={layout} setLayout={onLayout} size="sm" />
        </div>

        <div className={styles.period} data-span={sameDay(period.startDate, period.endDate) ? 'day' : 'range'}>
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

        {!compact && <div className={styles.filters}>{fields}</div>}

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
        {compact && (
          <span ref={filtersButton} className={styles.filterTrigger} data-active={activeFilters > 0}>
            <Button
              aria-expanded={filtersOpen}
              aria-haspopup="dialog"
              aria-label={activeFilters > 0 ? `Filtros: ${activeFilters} ${activeFilters === 1 ? 'activo' : 'activos'}` : 'Filtros'}
              iconName="IconFilter"
              iconSize={20}
              styles={{ justifyContent: 'center' }}
              onClick={() => setFiltersOpen(true)}
              title="Filtros"
              type="button"
            />
            {activeFilters > 0 && <i className={styles.filterBadge} aria-hidden="true">{activeFilters}</i>}
          </span>
        )}
        {!compact && onManageStatuses && (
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
        {/* Phones: «Todos» leads the first row instead of taking a line of its own. */}
        {!leadsFirstFamily && allChip}
        {/* Two filter families, as on the board: the store's stages and the system's financial lanes. */}
        {families.map((family, index) => (
          <ChipFamily
            key={family.key}
            family={family.key}
            label={family.label}
            list={family.list}
            leading={leadsFirstFamily && index === 0 ? allChip : undefined}
            selectedColumns={selectedColumns}
            onToggleColumn={onToggleColumn}
          />
        ))}
      </div>

      <LateralModal
        open={compact && filtersOpen}
        direction="bottom"
        handleClose={closeFilters}
        ariaLabel="Filtros de pedidos"
        className={styles.sheet}
        duration={240}
        style={{ height: 'auto', width: '100%' }}
      >
        <div className={styles.sheetBody}>
          <header className={styles.sheetHeader}>
            <h2>Filtros</h2>
            <button type="button" className={styles.sheetClose} aria-label="Cerrar filtros" onClick={closeFilters}>
              <Icon icon="IconClose" size={18} color="currentColor" />
            </button>
          </header>

          <div className={styles.sheetFields}>{fields}</div>

          {onManageStatuses && (
            <button type="button" className={styles.sheetLink} onClick={() => { closeFilters(); onManageStatuses() }}>
              <Icon icon="IconConfig" size={18} color="currentColor" />
              <span>Configurar estados y flujo</span>
              <Icon icon="IconArrowRight" size={16} color="currentColor" />
            </button>
          )}

          <footer className={styles.sheetFooter}>
            <button
              type="button"
              className={styles.sheetReset}
              disabled={activeFilters === 0}
              onClick={() => { onTable?.(''); onSort('manual') }}
            >
              Limpiar
            </button>
            <button type="button" className={styles.sheetApply} onClick={closeFilters}>Ver pedidos</button>
          </footer>
        </div>
      </LateralModal>
    </div>
  )
}
