'use client'

import type { ClientSort } from 'npm-pkg-hook'
import {
  Button,
  Icon,
  InputQuery,
  NewSelect,
  ReportDateRangePicker,
  type ReportDateRangeValue,
  StatusTag,
  useDateFormatter
} from 'pkg-components'

import {
  CLIENT_SORT_OPTIONS,
  type ClientDateFilter,
  type ClientDateRange,
  toCalendarDay
} from '../filters'
import styles from '../styles.module.css'

interface ClientsToolbarProps {
  searchInput: string
  onSearch: (value: string) => void
  sort: ClientSort
  onSort: (value: ClientSort) => void
  dateFilter: ClientDateFilter
  customRange: ClientDateRange | null
  /** Aplica un rango de fecha de registro elegido en el selector. */
  onDateRange: (range: ClientDateRange) => void
  hasActiveFilters: boolean
  onClear: () => void
  onRefresh: () => void
  refreshing: boolean
  /** Muestra el indicador de carga dentro del buscador. */
  searching?: boolean
  updatedAt: Date | null
  /** `null` mientras no se conoce el total. */
  resultCount: number | null
}

type SelectEvent = { target?: { value?: unknown } }

const parseCalendarDay = (value: string): Date => {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Barra de herramientas de Clientes: búsqueda, rango de fecha de registro (siempre visible),
 * orden, actualización, limpieza y chips de filtros activos.
 */
export const ClientsToolbar = ({
  searchInput,
  onSearch,
  sort,
  onSort,
  dateFilter,
  customRange,
  onDateRange,
  hasActiveFilters,
  onClear,
  onRefresh,
  refreshing,
  searching = false,
  updatedAt,
  resultCount
}: ClientsToolbarProps) => {
  const { formatTime, formatDate } = useDateFormatter()
  const dateActive = dateFilter !== 'all' && customRange !== null

  // Sin filtro aplicado el selector muestra hoy como punto de partida; no filtra hasta confirmar.
  const pickerValue: ReportDateRangeValue = dateActive
    ? {
        startDate: parseCalendarDay(customRange.start),
        endDate: parseCalendarDay(customRange.end),
        preset: 'custom'
      }
    : { startDate: new Date(), endDate: new Date(), preset: 'today' }

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarBar}>
        <div className={styles.search}>
          <InputQuery
            dataForm={{ search: searchInput }}
            handleChange={event => onSearch(event.target.value)}
            loading={searching}
            placeholder='Buscar por nombre, documento, teléfono o correo'
          />
        </div>

        <div className={styles.period}>
          <ReportDateRangePicker
            label=''
            maxDate={new Date()}
            onChange={(range: ReportDateRangeValue) => onDateRange({
              start: toCalendarDay(range.startDate),
              end: toCalendarDay(range.endDate)
            })}
            value={pickerValue}
          />
        </div>

        <div className={styles.select}>
          <NewSelect
            getOptionValue={option => String((option as { value: string }).value)}
            id='clients-sort'
            name='sort'
            onChange={(event: SelectEvent) => {
              const value = String(event?.target?.value ?? '')
              if (CLIENT_SORT_OPTIONS.some(option => option.value === value)) {onSort(value as ClientSort)}
            }}
            optionName='name'
            options={CLIENT_SORT_OPTIONS}
            title='Ordenar'
            value={sort}
          />
        </div>

        <div className={styles.toolbarActions}>
          <Button
            aria-busy={refreshing}
            aria-label='Actualizar clientes'
            iconName='IconReload'
            iconSize={20}
            loading={refreshing}
            onClick={() => { if (!refreshing) {onRefresh()} }}
            styles={{ justifyContent: 'center' }}
            title='Actualizar'
            type='button'
          />
        </div>
      </div>

      <div className={styles.metaRow}>
        <div aria-label='Filtros activos' className={styles.chips} role='group'>
          {searchInput.trim() !== '' && <span className={styles.chip}>Búsqueda: {searchInput.trim()}</span>}
          {dateActive && (
            <span className={styles.chip}>
              Registro: {formatDate(parseCalendarDay(customRange.start))} — {formatDate(parseCalendarDay(customRange.end))}
            </span>
          )}
          {!dateActive && <span className={styles.hint}>Fecha de registro: todas</span>}
          {sort !== 'newest' && <span className={styles.chip}>Orden: {CLIENT_SORT_OPTIONS.find(o => o.value === sort)?.name}</span>}
          {hasActiveFilters && (
            <button className={styles.clearButton} onClick={onClear} type='button'>
              Limpiar filtros
            </button>
          )}
        </div>

        <div aria-live='polite' className={styles.resultMeta}>
          {resultCount !== null && (
            <StatusTag
              label={`${resultCount} resultado${resultCount === 1 ? '' : 's'}`}
              size='sm'
              tone='progress'
            />
          )}
          {updatedAt && (
            <StatusTag
              hideIcon
              label={(
                <span className={styles.updatedLabel}>
                  <Icon color='currentColor' icon='time' size={12} />
                  Actualizado {formatTime(updatedAt, { seconds: false })}
                </span>
              )}
              size='sm'
              title={`Actualizado ${formatTime(updatedAt, { seconds: false })}`}
              tone='pending'
            />
          )}
        </div>
      </div>
    </div>
  )
}
