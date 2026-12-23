'use client'

import {
  type SupplierPayable, type SupplierPayableBucket, type SupplierPayment, useSupplierPayables, useSupplierPayments
} from 'npm-pkg-hook'
import {
  type ActiveFilterItem, Button, FilterBar, InputQuery, SegmentedControl
} from 'pkg-components'
import { useContext, useEffect, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { RelatedFilter, useRelatedFilter } from '../components/RelatedFilter'
import { ApplyAdvanceDialog } from './ApplyAdvanceDialog'
import {
  BALANCES_PAGE_SIZE, type BalancesFilters, BalancesPanel
} from './components/BalancesPanel'
import { PayablesSummary } from './components/PayablesSummary'
import { PaymentDetailDialog } from './components/PaymentDetailDialog'
import { PAYMENTS_PAGE_SIZE, PaymentsPanel } from './components/PaymentsPanel'
import { bucketLabel, QUICK_FILTERS } from './format'
import { PayDialog } from './pay/PayDialog'
import type { SupplierChoice } from './pay/SupplierPicker'
import styles from './payables.module.css'
import { usePayInvoiceLink } from './usePayInvoiceLink'

type Tab = 'balances' | 'payments'
const VIEWS: ReadonlyArray<{ value: Tab, label: string, icon: string }> = [
  { value: 'balances', label: 'Saldos por proveedor', icon: 'IconSupplierBill' },
  { value: 'payments', label: 'Historial de pagos', icon: 'IconHistory' }
]
const QUICK_VALUES = new Set<string>(QUICK_FILTERS.map(item => item.value))

/** Debounce de la búsqueda: la caja de texto responde al instante y la consulta espera una pausa. */
const useDebounced = (value: string, delay = 300): string => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

const choiceOf = (row: SupplierPayable): SupplierChoice => ({
  id: row.thirdPartyId, name: row.supplierName ?? 'Proveedor sin nombre', tradeName: row.tradeName, document: row.document, payable: row
})

/**
 * Cuentas por pagar: resumen de la cartera, antigüedad por tramos, saldos por proveedor e historial de pagos en una sola
 * pantalla. Cada sección carga y falla por separado; un fallo nunca se presenta como «sin registros».
 */
export const PayablesView = () => {
  const { canOperation, ready } = useAccess()
  const { sendNotification } = useContext(Context)
  const [tab, setTab] = useState<Tab>('balances')
  const [filters, setFilters] = useState<BalancesFilters>({ search: '', bucket: null, page: 1 })
  const search = useDebounced(filters.search)
  const [paymentsPage, setPaymentsPage] = useState(1)
  const [paymentsSupplier, setPaymentsSupplier] = useState<{ id: string, name: string } | null>(null)
  const [paying, setPaying] = useState<{ supplier: SupplierChoice | null, invoiceId?: string } | null>(null)
  const [detail, setDetail] = useState<SupplierPayment | null>(null)
  const [applying, setApplying] = useState<SupplierPayment | null>(null)

  const scope = useRelatedFilter('supplier')
  const payables = useSupplierPayables({ thirdPartyId: scope.id, search, bucket: filters.bucket, limit: BALANCES_PAGE_SIZE, offset: (filters.page - 1) * BALANCES_PAGE_SIZE })
  const payments = useSupplierPayments({ thirdPartyId: scope.id ?? paymentsSupplier?.id ?? null, limit: PAYMENTS_PAGE_SIZE, offset: (paymentsPage - 1) * PAYMENTS_PAGE_SIZE })

  // Si el total baja (pago registrado, filtro), vuelve a la última página válida.
  useEffect(() => {
    const last = Math.max(1, Math.ceil(payables.total / BALANCES_PAGE_SIZE))
    if (!payables.loading && !payables.errorMessage && filters.page > last) {setFilters(current => ({ ...current, page: last }))}
  }, [payables.total, payables.loading, payables.errorMessage, filters.page])
  useEffect(() => {
    const last = Math.max(1, Math.ceil(payments.total / PAYMENTS_PAGE_SIZE))
    if (!payments.loading && !payments.errorMessage && paymentsPage > last) {setPaymentsPage(last)}
  }, [payments.total, payments.loading, payments.errorMessage, paymentsPage])

  const updateFilters = (next: Partial<BalancesFilters>) => setFilters(current => ({ ...current, ...next }))
  const canPay = canOperation('paySupplier')
  usePayInvoiceLink({
    enabled: ready && canPay,
    // La respuesta puede tardar: si entretanto se abrió otro pago, ese manda.
    onPay: (supplier, invoiceId) => setPaying(current => current ?? { supplier: choiceOf(supplier), invoiceId }),
    onUnavailable: description => sendNotification({ title: 'No se abrió el pago', description, backgroundColor: 'warning' })
  })
  const scopedName = payables.items.find(row => row.thirdPartyId === scope.id)?.supplierName ??
    payments.items.find(row => row.thirdPartyId === scope.id)?.supplierName ?? 'Proveedor de la orden'
  // Única fuente de verdad de los filtros: `filters` (búsqueda y tramo) y el proveedor del historial.
  const activeFilters: ActiveFilterItem[] = tab === 'balances'
    ? [
      ...(filters.search.trim() ? [{ id: 'search', label: 'Búsqueda', value: filters.search.trim(), onRemove: () => updateFilters({ search: '', page: 1 }) }] : []),
      ...(filters.bucket ? [{ id: 'bucket', label: QUICK_VALUES.has(filters.bucket) ? 'Filtro' : 'Antigüedad', value: bucketLabel(filters.bucket), onRemove: () => updateFilters({ bucket: null, page: 1 }) }] : [])
    ]
    : paymentsSupplier && !scope.id ? [{ id: 'supplier', label: 'Proveedor', value: paymentsSupplier.name, onRemove: () => { setPaymentsSupplier(null); setPaymentsPage(1) } }] : []
  // Buscando: desde la primera tecla (pausa del debounce) hasta que llega la respuesta del servidor.
  const searching = tab === 'balances' && (filters.search !== search || (payables.loading && Boolean(search.trim())))
  const filtering = activeFilters.length > 0
  const clearFilters = () => {
    if (tab === 'balances') {updateFilters({ search: '', bucket: null, page: 1 })} else {setPaymentsSupplier(null); setPaymentsPage(1)}
  }
  const clearSupplier = () => {
    scope.remove()
    setPaymentsSupplier(null)
    setPaymentsPage(1)
    updateFilters({ page: 1 })
  }

  return (
    <section className={styles.page}>
      {/* El título lo pone el encabezado global; aquí van la explicación y la acción principal. */}
      <div className={styles.intro}>
        <PurchaseGuide current='payables' />
        {canPay && (
          <Button className={styles.primaryAction} iconName='IconSupplierPayment' iconSize={22} onClick={() => setPaying({ supplier: null })} primary type='button'>
            Pagar a proveedor
          </Button>
        )}
      </div>

      <PayablesSummary
        bucket={filters.bucket}
        errorMessage={payables.errorMessage}
        loading={payables.loading}
        networkError={payables.networkError}
        onBucket={bucket => { setTab('balances'); updateFilters({ bucket, page: 1 }) }}
        onRetry={() => { void payables.refetch() }}
        summary={payables.summary}
      />

      <FilterBar
        activeFilters={activeFilters}
        ariaLabel='Vista y filtros de cuentas por pagar'
        className={styles.toolbar}
        fields={tab === 'balances'
          ? (
            <SegmentedControl
              ariaLabel='Filtros rápidos de saldos'
              className={styles.quickFilters}
              onChange={(value: string) => updateFilters({ bucket: value === 'ALL' ? null : value as SupplierPayableBucket, page: 1 })}
              options={QUICK_FILTERS}
              size='sm'
              value={filters.bucket === null ? 'ALL' : QUICK_VALUES.has(filters.bucket) ? filters.bucket : null}
              variant='chips'
            />
          )
          : undefined}
        loading={tab === 'balances' ? payables.refreshing || searching : payments.refreshing}
        onClearAll={clearFilters}
        // El conteo acompaña a los filtros activos; sin filtros lo da el pie de la tabla.
        resultCount={!filtering || searching ? null
          : tab === 'balances'
            ? payables.loading || payables.errorMessage ? null : payables.total
            : payments.loading || payments.errorMessage ? null : payments.total}
        resultLabel={count => (tab === 'balances' ? (count === 1 ? 'proveedor' : 'proveedores') : (count === 1 ? 'pago' : 'pagos'))}
        search={tab === 'balances'
          ? (
            <InputQuery
              aria-label='Buscar proveedor por nombre, razón social o NIT'
              autoComplete='off'
              dataForm={{ search: filters.search }}
              density='compact'
              handleChange={event => updateFilters({ search: event.target.value, page: 1 })}
              loading={searching}
              name='payables-search'
              onKeyDown={event => { if (event.key === 'Escape' && filters.search) {updateFilters({ search: '', page: 1 })} }}
              placeholder='Buscar proveedor, razón social o NIT'
            />
          )
          : undefined}
        views={(
          <SegmentedControl
            ariaLabel='Secciones de cuentas por pagar'
            className={styles.viewSwitch}
            onChange={(value: Tab) => setTab(value)}
            options={VIEWS}
            value={tab}
          />
        )}
      />

      {scope.id && tab === 'balances' && (
        <RelatedFilter
          description='Saldos y anticipos de este proveedor en todas sus compras.'
          label={scopedName}
          onRemove={clearSupplier}
        />
      )}

      {tab === 'balances'
        ? (
          <BalancesPanel
            canPay={canPay}
            errorMessage={payables.errorMessage}
            filters={filters}
            fromOrder={!!scope.id}
            items={payables.items}
            loading={payables.loading}
            networkError={payables.networkError}
            onFilters={updateFilters}
            onPay={row => setPaying({ supplier: choiceOf(row) })}
            onRetry={() => { void payables.refetch() }}
            onShowPayments={row => { setPaymentsSupplier({ id: row.thirdPartyId, name: row.supplierName ?? 'Proveedor' }); setPaymentsPage(1); setTab('payments') }}
            refreshing={payables.refreshing}
            total={payables.total}
          />
        )
        : (
          <PaymentsPanel
            errorMessage={payments.errorMessage}
            items={payments.items}
            loading={payments.loading}
            networkError={payments.networkError}
            onOpen={setDetail}
            onPage={setPaymentsPage}
            onRetry={() => { void payments.refetch() }}
            page={paymentsPage}
            refreshing={payments.refreshing}
            supplierFilter={scope.id ? { id: scope.id, name: scopedName } : paymentsSupplier}
            total={payments.total}
          />
        )}

      <PayDialog initialInvoiceId={paying?.invoiceId ?? null} initialSupplier={paying?.supplier ?? null} onClose={() => setPaying(null)} onUncertainOutcome={() => { void payments.refetch(); void payables.refetch() }} show={paying !== null} />
      <PaymentDetailDialog
        canApplyAdvance={canOperation('applySupplierAdvance')}
        canVoid={canOperation('voidSupplierPayment')}
        onApplyAdvance={payment => { setApplying(payment); setDetail(null) }}
        onClose={() => setDetail(null)}
        onUncertainOutcome={() => { void payments.refetch(); void payables.refetch() }}
        payment={detail}
      />
      {applying && <ApplyAdvanceDialog onClose={() => { setApplying(null); void payments.refetch(); void payables.refetch() }} payment={applying} />}
    </section>
  )
}
