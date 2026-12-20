'use client'

import {
  type ThirdParty, useSupplierProductCounts, useThirdParties, useThirdParty
} from 'npm-pkg-hook'
import { HighlightMatch, NewSelect } from 'pkg-components'
import {
  type CSSProperties, useMemo, useState
} from 'react'

import styles from './SupplierCombobox.module.css'

const SEARCH_LIMIT = 20
const ALL = '__all__'

type SupplierOption = {
  id: string
  label: string
  name: string
  document: string
  termDays: number | null
}

const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase() ?? '').join('') || '·'

const documentOf = (supplier: Pick<ThirdParty, 'docType' | 'docNumber' | 'dv'>): string =>
  [supplier.docType, [supplier.docNumber, supplier.dv].filter(value => value !== null && value !== undefined && value !== '').join('-')].filter(Boolean).join(' ')

const toOption = (supplier: ThirdParty): SupplierOption => ({
  id: supplier.id,
  label: supplier.name,
  name: supplier.tradeName && supplier.tradeName !== supplier.name ? `${supplier.name} · ${supplier.tradeName}` : supplier.name,
  document: documentOf(supplier),
  termDays: Number.isFinite(supplier.paymentTermDays) ? supplier.paymentTermDays : null
})

export interface SupplierComboboxProps {
  value: string | null
  onChange: (supplierId: string | null, supplier: ThirdParty | null) => void
  /** Etiqueta visible del campo. */
  title?: string
  /** Nombre accesible cuando no hay etiqueta visible (`title=''`). Por defecto «Proveedor». */
  ariaLabel?: string
  /** Primera opción «Todos los proveedores» (modo filtro). */
  allowAll?: boolean
  /** ACTIVE (por defecto) o null para incluir archivados (filtros de histórico). */
  status?: 'ACTIVE' | null
  disabled?: boolean
  required?: boolean
  errorMessage?: string
  name?: string
  compact?: boolean
  skip?: boolean
  /** Muestra en cada opción cuántos artículos tiene asociados el proveedor (una consulta agrupada por página). */
  showProductCounts?: boolean
  /** Acción «Crear proveedor» al pie de la lista cuando hay texto escrito; recibe la búsqueda. */
  onCreate?: (query: string) => void
}

const productCountLabel = (count: number | undefined): string | null => {
  if (count === undefined) {return null}
  if (count === 0) {return 'Sin productos asociados'}
  return count === 1 ? '1 producto asociado' : `${count} productos asociados`
}

/**
 * Selector de proveedor con búsqueda predictiva en el servidor (nombre, razón social o documento).
 * No carga todos los proveedores: consulta páginas de 20 mientras se escribe; el seleccionado se resuelve
 * por identificador aunque no esté en la página visible.
 * @param props
 * @returns Combobox accesible.
 */
export const SupplierCombobox = ({
  value, onChange, title = 'Proveedor', ariaLabel, allowAll = false, status = 'ACTIVE', disabled = false, required = false, errorMessage, name = 'supplier', compact = false, skip = false, showProductCounts = false, onCreate
}: SupplierComboboxProps) => {
  const [search, setSearch] = useState('')
  const list = useThirdParties({ role: 'SUPPLIER', status, search, limit: SEARCH_LIMIT, skip })
  const listed = value ? list.items.find(item => item.id === value) ?? null : null
  const productCounts = useSupplierProductCounts(list.items.map(item => item.id), skip || !showProductCounts)
  const lookup = useThirdParty(!skip && value && !listed ? value : null)
  const selected = listed ?? (lookup.thirdParty?.id === value ? lookup.thirdParty : null)

  const options = useMemo(() => {
    const base = list.items.map(toOption)
    // Sin búsqueda se fija el seleccionado arriba; con búsqueda solo aparece si coincide (su etiqueta va por selectedOption).
    if (selected && search.trim() === '' && !base.some(option => option.id === selected.id)) {base.unshift(toOption(selected))}
    return allowAll ? [{ id: ALL, label: 'Todos los proveedores', name: 'Todos los proveedores', document: '', termDays: null }, ...base] : base
  }, [allowAll, list.items, search, selected])

  const selectedOption = selected ? toOption(selected) : allowAll && !value ? options[0] : null
  const style = { '--ns-height': compact ? '40px' : '56px' } as CSSProperties

  return (
    <div className={compact ? styles.compact : styles.field}>
      <NewSelect<SupplierOption>
        action={Boolean(onCreate)}
        actionLabel={query => `Crear proveedor «${query}»`}
        autoSelectDefault={false}
        clearable={Boolean(value) && !required}
        disabled={disabled}
        emptyMessage={search ? 'Ningún proveedor coincide con la búsqueda' : 'No hay proveedores'}
        error={Boolean(errorMessage)}
        errorMessage={errorMessage}
        filterOption={() => true}
        getOptionLabel={option => option.label}
        getOptionValue={option => option.id}
        loading={list.loading}
        loadingMessage='Buscando proveedores…'
        name={name}
        onAction={onCreate}
        onSearch={setSearch}
        onValueChange={next => {
          const id = next && String(next) !== ALL ? String(next) : null
          onChange(id, id ? list.items.find(item => item.id === id) ?? (selected?.id === id ? selected : null) : null)
        }}
        options={options}
        placeholder={allowAll ? 'Todos los proveedores' : 'Busca por nombre, razón social o NIT'}
        preserveMissingValue
        renderOption={option => option.id === ALL
          ? <span className={styles.option}><span className={styles.optionName}>Todos los proveedores</span></span>
          : (
            <span className={styles.option}>
              <span aria-hidden='true' className={styles.avatar}>{initials(option.label)}</span>
              <span className={styles.optionText}>
                <HighlightMatch className={styles.optionName} query={search} text={option.name} />
                <span className={styles.optionMeta}>
                  {option.document && <HighlightMatch query={search} text={option.document} />}
                  {showProductCounts && productCountLabel(productCounts.counts.get(option.id)) && (
                    <span className={styles.optionCount}>{productCountLabel(productCounts.counts.get(option.id))}</span>
                  )}
                </span>
              </span>
            </span>
          )}
        ariaLabel={title ? undefined : ariaLabel ?? 'Proveedor'}
        required={required}
        selectedOption={selectedOption}
        style={style}
        title={title}
        value={value ?? (allowAll ? ALL : '')}
      />
      {list.errorMessage && <span className={styles.error} role='alert'>{list.errorMessage}</span>}
    </div>
  )
}
