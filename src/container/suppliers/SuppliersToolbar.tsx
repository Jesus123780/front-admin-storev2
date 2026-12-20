import {
  Button, InputQuery, NewSelect, SegmentedControl
} from 'pkg-components'

import { TAX_FLAG_LABELS } from './form'
import styles from './SuppliersList.module.css'
import type { SupplierFilters, SuppliersList } from './useSuppliersList'

type Option = { value: string, label: string }

const PAYMENT_OPTIONS: Option[] = [
  { value: 'CASH', label: 'Contado' },
  { value: 'CREDIT', label: 'Crédito' }
]

const TAX_OPTIONS: Option[] = [
  { value: TAX_FLAG_LABELS[0].key, label: TAX_FLAG_LABELS[0].label },
  { value: 'notVatResponsible', label: 'No responsable de IVA' },
  ...TAX_FLAG_LABELS.slice(1).map(({ key, label }) => ({ value: key, label }))
]

const optionLabel = (option: Option) => option.label
const optionValue = (option: Option) => option.value

export const SuppliersToolbar = ({ list }: { list: SuppliersList }) => (
  <div className={styles.toolbar} role='group' aria-label='Buscar y filtrar proveedores'>
    <SegmentedControl
      className={styles.segments}
      ariaLabel='Estado del proveedor'
      value={list.status}
      options={[
        { value: 'ACTIVE', label: 'Activos', count: list.activeTotal },
        { value: 'ARCHIVED', label: 'Archivados', count: list.archivedTotal }
      ]}
      onChange={list.changeStatus}
    />
    <div className={styles.search} role='search'>
      <InputQuery
        className={styles.query}
        aria-label='Buscar proveedores por nombre o documento'
        name='suppliers-search'
        autoComplete='off'
        placeholder='Buscar por nombre o documento'
        dataForm={{ search: list.search }}
        // Indicador desde la primera tecla: cubre la espera del debounce y la consulta.
        loading={list.pending || (list.loading && Boolean(list.search))}
        handleChange={event => list.setSearch(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {list.applySearch(list.search)}
          if (event.key === 'Escape' && list.search) {list.setSearch(''); list.applySearch('')}
        }}
      />
    </div>
    <div className={styles.filters}>
      <div className={styles.filter} data-active={Boolean(list.filters.paymentTerm)}>
        <NewSelect<Option>
          name='suppliers-payment-term'
          ariaLabel='Condiciones de pago'
          placeholder='Pago'
          autoSelectDefault={false}
          clearable
          options={PAYMENT_OPTIONS}
          getOptionLabel={optionLabel}
          getOptionValue={optionValue}
          value={list.filters.paymentTerm ?? null}
          onValueChange={value => list.changeFilters({ paymentTerm: (value || null) as SupplierFilters['paymentTerm'] })}
        />
      </div>
      <div className={styles.filter} data-active={Boolean(list.filters.taxFlag)}>
        <NewSelect<Option>
          name='suppliers-tax-flag'
          ariaLabel='Perfil tributario'
          placeholder='Perfil tributario'
          autoSelectDefault={false}
          clearable
          options={TAX_OPTIONS}
          getOptionLabel={optionLabel}
          getOptionValue={optionValue}
          value={list.filters.taxFlag ?? null}
          onValueChange={value => list.changeFilters({ taxFlag: (value || null) as SupplierFilters['taxFlag'] })}
        />
      </div>
      {(list.filtered || list.search) && (
        <Button
          type='button'
          className={styles.clear}
          iconName='IconCancel'
          iconSize={16}
          borderRadius='10px'
          padding='0 10px'
          onClick={list.clear}
          aria-label='Limpiar filtros'
          title='Limpiar filtros'
        >
          <span>Limpiar</span>
        </Button>
      )}
    </div>
  </div>
)
