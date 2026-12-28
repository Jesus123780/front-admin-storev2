import type { CategorySort } from 'npm-pkg-hook'
import {
 type ActiveFilterItem, FilterBar, Icon, InputQuery, NewSelect, SegmentedControl, Tooltip 
} from 'pkg-components'
import type { ReactNode } from 'react'

import {
 DEFAULT_SORT, SORT_OPTIONS, sortValue, type StatusFilter, toSort 
} from './model'
import styles from './styles.module.css'
import type { CategoriesList } from './useCategoriesList'

type SortOption = (typeof SORT_OPTIONS)[number]

const optionLabel = (option: SortOption) => option.label
const optionValue = (option: SortOption) => option.value

const SORT_HELP = 'El orden se aplica a todas las categorías, no solo a las de esta página. En los encabezados de la tabla, mantén Mayús (Shift) y haz clic para sumar otro criterio.'

/** Orden principal y desempate: hace con toques lo mismo que Mayús + clic en los encabezados. */
const SortFields = ({ children, sort, onChange }: { children: ReactNode, sort: CategorySort[], onChange: (sort: CategorySort[]) => void }) => {
  const [first, second, ...rest] = sort
  const select = (props: { label: string, name: string, options: SortOption[], value: string | null, clearable?: boolean, placeholder?: string, onSelect: (value: string | null) => void }) => (
    <div className={styles.sortField}>
      <NewSelect<SortOption>
        ariaLabel={props.label}
        autoSelectDefault={false}
        clearable={props.clearable === true}
        density='compact'
        getOptionLabel={optionLabel}
        getOptionValue={optionValue}
        name={props.name}
        onValueChange={value => props.onSelect(value ? String(value) : null)}
        options={props.options}
        placeholder={props.placeholder}
        value={props.value}
      />
    </div>
  )
  return (
    <div className={styles.sort}>
      {select({
        label: 'Ordenar por',
        name: 'categories-sort',
        options: [...SORT_OPTIONS],
        value: first ? sortValue(first) : DEFAULT_SORT,
        onSelect: value => {
          const next = value ?? DEFAULT_SORT
          if (next === (first ? sortValue(first) : DEFAULT_SORT)) {return}
          const chosen = toSort(next)
          onChange(next === DEFAULT_SORT ? [] : [chosen, ...sort.slice(1).filter(item => item.field !== chosen.field)])
        }
      })}
      {first && select({
        label: 'Luego ordenar por',
        name: 'categories-sort-then',
        clearable: true,
        placeholder: 'Luego por…',
        options: SORT_OPTIONS.filter(option => toSort(option.value).field !== first.field),
        value: second ? sortValue(second) : null,
        onSelect: value => {
          if (value === (second ? sortValue(second) : null)) {return}
          const chosen = value ? toSort(value) : null
          onChange(chosen ? [first, chosen, ...rest.filter(item => item.field !== chosen.field)] : [first])
        }
      })}
      <Tooltip text={SORT_HELP} position='bottom' portal>
        <button type='button' className={styles.help} aria-label='Cómo funciona el orden'>
          <Icon icon='IconInfo' size={18} color='currentColor' style={{ cursor: 'inherit' }} />
        </button>
      </Tooltip>
      {children}
    </div>
  )
}

export const CategoriesToolbar = ({ list, searchId, onRefresh }: { list: CategoriesList, searchId: string, onRefresh: () => void }) => {
  const { counts } = list
  const filters: ActiveFilterItem[] = list.term === ''
    ? []
    : [{ id: 'search', label: 'Búsqueda', value: list.term, onRemove: () => list.applySearch('') }]

  return (
    <FilterBar
      activeFilters={filters}
      ariaLabel='Buscar, filtrar y ordenar categorías'
      className={styles.toolbar}
      fields={(
        <SortFields sort={list.sort} onChange={list.changeSort}>
          <button type='button' className={styles.iconButton} aria-label='Actualizar categorías' title='Actualizar' disabled={list.busy} onClick={onRefresh}>
            <Icon icon='IconReload' size={18} color='currentColor' style={{ cursor: 'inherit' }} />
          </button>
        </SortFields>
      )}
      layout='stacked'
      loading={list.busy}
      // Los contadores de las pestañas son del comercio; este es el de la búsqueda.
      resultCount={list.term !== '' && !list.busy && !list.failed ? list.total : null}
      search={(
        <InputQuery
          aria-label='Buscar categorías por nombre o descripción'
          autoComplete='off'
          dataForm={{ search: list.search }}
          density='compact'
          enterKeyHint='search'
          handleChange={event => list.setSearch(event.target.value)}
          id={searchId}
          loading={list.searching}
          name='categories-search'
          onClear={() => list.applySearch('')}
          onKeyDown={event => { if (event.key === 'Enter') {event.preventDefault(); list.applySearch(list.search)} }}
          placeholder='Buscar categorías'
        />
      )}
      views={(
        <SegmentedControl<StatusFilter>
          ariaLabel='Estado de las categorías'
          onChange={list.changeStatus}
          options={[
            { value: 'all', label: 'Todas', count: counts?.total, hint: 'Activas e inactivas' },
            { value: 'active', label: 'Activas', count: counts?.active },
            { value: 'inactive', label: 'Inactivas', count: counts?.inactive },
            { value: 'archived', label: 'Archivadas', count: counts?.archived }
          ]}
          value={list.status}
          variant='underline'
        />
      )}
    />
  )
}
