'use client'

import { CheckboxCube, ContextualEmptyState, Icon, Options, SearchBar, Skeleton } from 'pkg-components'
import { useId, useMemo, useState, type FC } from 'react'

import type { ReportCatalogCategory, ReportDefinition, ReportFormat } from './reports.types'
import styles from './styles.module.css'

interface ReportCatalogProps {
  categories: ReportCatalogCategory[]
  isLoading: boolean
  selected: Set<string>
  format: ReportFormat
  onToggle: (reportId: string) => void
  onToggleCategory: (reports: ReportDefinition[], selectAll: boolean) => void
}

const icons: Record<string, string> = {
  SALES: 'IconSales', PRODUCTS: 'IconBox', INVENTORY: 'IconInventory',
  PURCHASES: 'IconSupplier', EXPENSES: 'IconWallet', CASH: 'IconCashRegister',
  BILLING: 'IconInvoice', CLIENTS: 'IconUser', EMPLOYEES: 'IconPlusUser', FINANCIAL: 'IconChart'
}
const searchText = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const domId = (value: string): string => value.replace(/[^a-zA-Z0-9_-]/g, '-')
const unique = (reports: ReportDefinition[]): ReportDefinition[] => [...new Map(reports.map(report => [report.id, report])).values()]

export const ReportCatalog: FC<ReportCatalogProps> = ({ categories, isLoading, selected, format, onToggle, onToggleCategory }) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')
  const instanceId = domId(useId())
  const normalizedQuery = searchText(query)
  const visible = useMemo(() => categories.map((group, index) => {
    const reports = unique(group.reports)
    const matching = !normalizedQuery || searchText(group.label).includes(normalizedQuery)
      ? reports
      : reports.filter(report => searchText(`${report.name} ${report.description}`).includes(normalizedQuery))
    return { ...group, index, reports, matching }
  }).filter(group => group.matching.length > 0), [categories, normalizedQuery])

  if (isLoading && categories.length === 0) {
    return <div aria-label='Cargando catálogo de reportes' role='status' className={styles.catalog}><Skeleton numberObject={5} height={60} borderRadius='12px' margin='0 0 4px' /></div>
  }
  if (!isLoading && categories.length === 0) {
    return <ContextualEmptyState icon='IconChart' title='No hay reportes disponibles' description='Tu usuario no tiene reportes habilitados en este comercio.' layout='stacked' appearance='plain' />
  }

  return (
    <div className={styles.catalog}>
      <SearchBar ariaLabel='Buscar reportes' formAriaLabel='Buscar en el catálogo' padding='0' placeholder='Buscar reportes…' value={query} handleChange={setQuery} onClear={() => setQuery('')} />
      {isLoading && <span className={styles.loadingHint} role='status'>Actualizando catálogo…</span>}
      {visible.length === 0 && <ContextualEmptyState appearance='plain' layout='stacked' icon='IconSearch' title='No encontramos reportes' description='Prueba con otro nombre o categoría.' actions={[{ id: 'clear', label: 'Limpiar búsqueda', onClick: () => setQuery('') }]} />}
      {visible.map(group => {
        const selectable = group.reports.filter(report => report.enabled && report.supportedFormats.includes(format))
        const selectedCount = selectable.filter(report => selected.has(report.id)).length
        const allSelected = selectable.length > 0 && selectedCount === selectable.length
        const isOpen = expanded[`${normalizedQuery ? 'search' : 'catalog'}-${group.category}`] ?? (normalizedQuery !== '' || group.index === 0)
        const key = `${normalizedQuery ? 'search' : 'catalog'}-${group.category}`
        const panelId = `${instanceId}-category-${group.index}`
        const unavailable = group.reports.length - selectable.length
        const countText = selectable.length === 0
          ? 'Sin reportes disponibles'
          : `${selectable.length} ${selectable.length === 1 ? 'disponible' : 'disponibles'}${unavailable > 0 ? ` · ${unavailable} no disponible${unavailable === 1 ? '' : 's'}` : ''}`

        return (
          <section key={group.category} className={styles.category} aria-label={group.label} data-empty={selectable.length === 0}>
            {/* Outside the disclosure button: a checkbox cannot live inside a <button>. */}
            <div className={styles.categoryCheck}>
              <CheckboxCube checked={allSelected} disabled={selectable.length === 0} id={`${panelId}-all`} indeterminate={selectedCount > 0 && !allSelected} label={<span className={styles.srOnly}>Seleccionar todos los reportes de {group.label}</span>} onChange={() => onToggleCategory(selectable, !allSelected)} size='sm' />
            </div>
            <Options
              active={isOpen}
              className={styles.categoryOptions}
              endAdornment={selectable.length > 0 && <span className={styles.categorySelection} data-selected={selectedCount > 0}>{selectedCount} de {selectable.length} {selectable.length === 1 ? 'seleccionado' : 'seleccionados'}</span>}
              handleClick={() => setExpanded(previous => ({ ...previous, [key]: !isOpen }))}
              icon={<span className={styles.categoryIcon}><Icon icon={icons[group.category.toUpperCase()] ?? 'IconChart'} size={20} color='currentColor' /></span>}
              label={(
                <span className={styles.categoryInfo}>
                  <span className={styles.categoryName}>{group.label}</span>
                  <span className={styles.categoryCount}>{countText}{selectedCount > 0 && <span className={styles.inlineSelection}> · {selectedCount} {selectedCount === 1 ? 'seleccionado' : 'seleccionados'}</span>}</span>
                </span>
              )}
              variant='ghost'
            >
              <ul id={panelId} className={styles.reportList} aria-label={`Reportes de ${group.label}`}>
                {isOpen && group.matching.map(report => {
                  const disabled = !report.enabled || !report.supportedFormats.includes(format)
                  const isSelected = !disabled && selected.has(report.id)
                  const reason = !report.enabled ? report.disabledReason || 'No disponible actualmente.' : !report.supportedFormats.includes(format) ? `No disponible en ${format}.` : undefined
                  return (
                    <li key={report.id} className={styles.reportRow} data-selected={isSelected} data-disabled={disabled}>
                      <CheckboxCube checked={isSelected} disabled={disabled} id={`${panelId}-${domId(report.id)}`} label={<span className={styles.reportText}><span className={styles.reportName}>{report.name}</span><span className={styles.reportDescription}>{report.description}</span>{reason && <span className={styles.reasonTag}>{reason}</span>}</span>} onChange={() => onToggle(report.id)} size='sm' />
                    </li>
                  )
                })}
              </ul>
            </Options>
          </section>
        )
      })}
    </div>
  )
}

export default ReportCatalog
