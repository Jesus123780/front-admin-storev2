'use client'

import {
  type SupplierPayable, type SupplierPayableBucket, useColorByLetters
} from 'npm-pkg-hook'
import {
  Icon, SearchBar, Section, SegmentedControl, StatusTag, Table, TableCell, type TableTitleColumn, Tooltip
} from 'pkg-components'
import { Fragment, useState } from 'react'

import {
  BUCKET_FILTERS, initials, isZero, money
} from '../format'
import styles from '../payables.module.css'
import { PagerFooter } from './PagerFooter'
import {
  EmptyState, ErrorState, RowsSkeleton
} from './SectionState'
import { SupplierInvoicesPreview } from './SupplierInvoicesPreview'

export const BALANCES_PAGE_SIZE = 20

const COLUMNS: TableTitleColumn[] = [
  { id: 'supplier', key: 'supplierName', name: 'Proveedor', justify: 'flex-start', width: 'minmax(200px, 1.8fr)', minWidth: 200 },
  { id: 'current', key: 'current', name: 'Al día', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'd30', key: 'days1to30', name: '1–30', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'd60', key: 'days31to60', name: '31–60', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'd90', key: 'days61to90', name: '61–90', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'over', key: 'over90', name: '+90', justify: 'flex-end', width: 'minmax(96px, 1fr)', minWidth: 96 },
  { id: 'total', key: 'openInvoices', name: 'Total pendiente', justify: 'flex-end', width: 'minmax(120px, 1.1fr)', minWidth: 120 },
  { id: 'advances', key: 'advances', name: 'Anticipos', justify: 'flex-end', width: 'minmax(104px, 1fr)', minWidth: 104 },
  { id: 'ledger', key: 'reconciled', name: 'Contabilidad', justify: 'flex-start', width: '128px', minWidth: 128 },
  { id: 'actions', key: '', name: 'Acciones', justify: 'flex-end', width: '176px', minWidth: 176 }
]

const AGING_KEYS = ['current', 'days1to30', 'days31to60', 'days61to90', 'over90'] as const

export interface BalancesFilters {
  search: string
  bucket: SupplierPayableBucket | null
  page: number
}

interface BalancesPanelProps {
  fromOrder?: boolean
  filters: BalancesFilters
  onFilters: (next: Partial<BalancesFilters>) => void
  items: SupplierPayable[]
  total: number
  loading: boolean
  refreshing: boolean
  errorMessage: string | null
  networkError: boolean
  onRetry: () => void
  canPay: boolean
  onPay: (row: SupplierPayable) => void
  onShowPayments: (row: SupplierPayable) => void
}

const Amount = ({ value, late = false, strong = false, advance = false }: { value: string, late?: boolean, strong?: boolean, advance?: boolean }) => {
  const zero = isZero(value)
  const tone = zero ? styles.amountZero : advance ? styles.amountAdvance : late ? styles.amountLate : ''
  return <span className={`${styles.amount} ${strong && !zero ? styles.amountStrong : ''} ${tone}`}>{zero ? '—' : money(value)}</span>
}

/** Saldos por proveedor: búsqueda y filtro por tramo en servidor, filas expandibles con las facturas que componen el saldo. */
export const BalancesPanel = ({
  filters, fromOrder, onFilters, items, total, loading, refreshing, errorMessage, networkError, onRetry, canPay, onPay, onShowPayments
}: BalancesPanelProps) => {
  const { getCustomColors } = useColorByLetters()
  const [expanded, setExpanded] = useState<string | null>(null)
  const filtered = Boolean(filters.search.trim()) || filters.bucket !== null
  const firstLoad = loading && !refreshing

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <SearchBar
            ariaLabel='Buscar proveedor'
            clearLabel='Limpiar búsqueda'
            formAriaLabel='Buscar proveedor en cuentas por pagar'
            handleChange={(value: string) => onFilters({ search: value, page: 1 })}
            loading={refreshing}
            onClear={() => onFilters({ search: '', page: 1 })}
            padding='0'
            placeholder='Buscar por nombre, razón social o NIT…'
            value={filters.search}
          />
        </div>
        <div className={styles.filters}>
          <SegmentedControl
            ariaLabel='Filtrar por vencimiento'
            onChange={(value: string) => onFilters({ bucket: value === 'ALL' ? null : value as SupplierPayableBucket, page: 1 })}
            options={BUCKET_FILTERS}
            value={filters.bucket ?? 'ALL'}
            variant='chips'
          />
        </div>
      </div>

      {errorMessage && <ErrorState message={errorMessage} networkError={networkError} onRetry={onRetry} retrying={loading} />}

      <div className={styles.tableCard}>
        {firstLoad && items.length === 0 && !errorMessage && <RowsSkeleton label='Cargando saldos por proveedor' />}
        {!firstLoad && !errorMessage && items.length === 0 && (
          filtered
            ? <EmptyState text='Prueba con otro nombre, documento o tramo de vencimiento.' title='Ningún proveedor coincide con los filtros' />
            : fromOrder
              ? <EmptyState text='Aquí aparecerán sus facturas pendientes de pago y anticipos disponibles.' title='Este proveedor no tiene saldos pendientes' />
              : <EmptyState text='Cuando registres facturas a crédito o anticipos, verás aquí los saldos por proveedor.' title='No tienes saldos pendientes con proveedores' />
        )}
        {items.length > 0 && (
          <Table
            data={items}
            enableKeyboardNav
            loading={refreshing}
            pagination={{ currentPage: filters.page, totalPages: Math.max(1, Math.ceil(total / BALANCES_PAGE_SIZE)), pageSize: BALANCES_PAGE_SIZE, mode: 'server' }}
            pointer={false}
            renderBody={(rows: SupplierPayable[], titles: TableTitleColumn[], first: number) => rows.map((row, index) => {
              const rowIndex = first + index
              const name = row.supplierName ?? 'Proveedor sin nombre'
              const colors = getCustomColors(name)
              const open = expanded === row.thirdPartyId
              const panelId = `payable-invoices-${row.thirdPartyId}`
              const hasDebt = !isZero(row.openInvoices)
              return (
                <Fragment key={row.thirdPartyId}>
                  <Section columnWidth={titles} odd padding='8px 0px'>
                    <TableCell col={0} row={rowIndex}>
                      <div className={styles.supplierCell}>
                        <span aria-hidden='true' className={styles.avatar} style={{ backgroundColor: colors.bgColor, color: colors.color, borderColor: `${colors.borderColor}50` }}>{initials(name)}</span>
                        <div className={styles.cellStack}>
                          <span className={styles.name} title={name}>{name}</span>
                          <span className={styles.meta}>{[row.tradeName, row.document].filter(Boolean).join(' · ') || 'Sin documento'}</span>
                        </div>
                      </div>
                    </TableCell>
                    {AGING_KEYS.map((key, offset) => (
                      <TableCell col={offset + 1} key={key} row={rowIndex}><Amount late={offset > 0} value={row[key]} /></TableCell>
                    ))}
                    <TableCell col={6} row={rowIndex}>
                      <div className={styles.cellStack} style={{ alignItems: 'flex-end', width: '100%' }}>
                        <Amount strong value={row.openInvoices} />
                        {row.invoiceCount + row.expenseCount > 0 && <span className={styles.meta}>{row.invoiceCount + row.expenseCount} doc.</span>}
                      </div>
                    </TableCell>
                    <TableCell col={7} row={rowIndex}><Amount advance value={row.advances} /></TableCell>
                    <TableCell col={8} row={rowIndex}>
                      {row.reconciled
                        ? <StatusTag label='Cuadra' size='sm' tone='success' />
                        : (
                          <Tooltip portal position='top' text={`Diario: 2205 ${money(row.ledgerPayable)} · 1330 ${money(row.ledgerAdvances)}. Documentos: ${money(row.openInvoices)} · anticipos ${money(row.advances)}.`}>
                            <span><StatusTag label='Diferencia' size='sm' tone='failed' /></span>
                          </Tooltip>
                        )}
                    </TableCell>
                    <TableCell col={9} row={rowIndex}>
                      <div className={styles.rowActions}>
                        {canPay && (
                          <button aria-label={`Pagar a ${name}`} className={`${styles.iconButton} ${styles.payButton}`} onClick={() => onPay(row)} type='button'>Pagar</button>
                        )}
                        <Tooltip portal position='top' text='Ver pagos del proveedor'>
                          <button aria-label={`Ver pagos de ${name}`} className={styles.iconButton} onClick={() => onShowPayments(row)} type='button'>
                            <Icon color='currentColor' icon='IconInvoice' size={14} />
                          </button>
                        </Tooltip>
                        <Tooltip portal position='top' text={open ? 'Ocultar facturas' : 'Ver facturas que componen el saldo'}>
                          <button
                            aria-controls={panelId}
                            aria-expanded={open}
                            aria-label={`${open ? 'Ocultar' : 'Ver'} facturas de ${name}`}
                            className={styles.iconButton}
                            disabled={!hasDebt}
                            onClick={() => setExpanded(open ? null : row.thirdPartyId)}
                            type='button'
                          >
                            <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}><Icon color='currentColor' icon='IconArrowBottom' size={12} /></span>
                          </button>
                        </Tooltip>
                      </div>
                    </TableCell>
                  </Section>
                  {open && <SupplierInvoicesPreview expenseCount={row.expenseCount} id={panelId} thirdPartyId={row.thirdPartyId} />}
                </Fragment>
              )
            })}
            stickyFirstColumn
            titles={COLUMNS}
          />
        )}
        <PagerFooter loading={loading} noun='proveedores' onPage={page => onFilters({ page })} page={filters.page} pageSize={BALANCES_PAGE_SIZE} shown={items.length} total={total} />
      </div>
    </>
  )
}
