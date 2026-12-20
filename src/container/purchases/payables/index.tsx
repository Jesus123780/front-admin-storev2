'use client'

import {
  type SupplierPayable, type SupplierPayment, useSupplierPayables, useSupplierPayments
} from 'npm-pkg-hook'
import { Button, SegmentedControl } from 'pkg-components'
import { useEffect, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { RelatedFilter, useRelatedFilter } from '../components/RelatedFilter'
import { ApplyAdvanceDialog } from './ApplyAdvanceDialog'
import {
  BALANCES_PAGE_SIZE, type BalancesFilters, BalancesPanel
} from './components/BalancesPanel'
import { PayablesSummary } from './components/PayablesSummary'
import { PaymentDetailDialog } from './components/PaymentDetailDialog'
import { PAYMENTS_PAGE_SIZE, PaymentsPanel } from './components/PaymentsPanel'
import { PayDialog } from './pay/PayDialog'
import type { SupplierChoice } from './pay/SupplierPicker'
import styles from './payables.module.css'

type Tab = 'balances' | 'payments'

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
  const { canOperation } = useAccess()
  const [tab, setTab] = useState<Tab>('balances')
  const [filters, setFilters] = useState<BalancesFilters>({ search: '', bucket: null, page: 1 })
  const search = useDebounced(filters.search)
  const [paymentsPage, setPaymentsPage] = useState(1)
  const [paymentsSupplier, setPaymentsSupplier] = useState<{ id: string, name: string } | null>(null)
  const [paying, setPaying] = useState<{ supplier: SupplierChoice | null } | null>(null)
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
  const scopedName = payables.items.find(row => row.thirdPartyId === scope.id)?.supplierName ??
    payments.items.find(row => row.thirdPartyId === scope.id)?.supplierName ?? 'Proveedor de la orden'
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
        {canPay && <Button className={styles.primaryAction} onClick={() => setPaying({ supplier: null })} primary type='button'>Pagar a proveedor</Button>}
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

      <div className={styles.tabsRow}>
        <SegmentedControl
          ariaLabel='Secciones de cuentas por pagar'
          onChange={(value: string) => setTab(value as Tab)}
          options={[
            { value: 'balances', label: 'Saldos por proveedor' },
            { value: 'payments', label: 'Historial de pagos' }
          ]}
          value={tab}
        />
      </div>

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
            onClearSupplier={clearSupplier}
            onOpen={setDetail}
            onPage={setPaymentsPage}
            onRetry={() => { void payments.refetch() }}
            page={paymentsPage}
            refreshing={payments.refreshing}
            supplierFilter={scope.id ? { id: scope.id, name: scopedName } : paymentsSupplier}
            total={payments.total}
          />
        )}

      <PayDialog initialSupplier={paying?.supplier ?? null} onClose={() => setPaying(null)} onUncertainOutcome={() => { void payments.refetch(); void payables.refetch() }} show={paying !== null} />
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
