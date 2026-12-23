'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import {
  type SupplierInvoice, type SupplierInvoiceSortKey, useGoodsReceiptsSummary, usePurchaseTrend, useSupplierInvoiceMutations, useSupplierInvoices, useSupplierInvoiceSummary, useUser
} from 'npm-pkg-hook'
import { Button } from 'pkg-components'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { NextStepCallout } from '../components/NextStepCallout'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { RelatedFilter, useRelatedFilter } from '../components/RelatedFilter'
import { hasTrendMovements } from '../purchase-trend-buckets'
import {
  DEFAULT_TREND_PRESET, PurchaseTrend, type PurchaseTrendRange, type PurchaseTrendSupplier
} from '../PurchaseTrend'
import { InvoiceDetail } from './components/InvoiceDetail'
import { InvoiceKpis } from './components/InvoiceKpis'
import { InvoicesTable } from './components/InvoicesTable'
import { InvoicesToolbar,type InvoiceView } from './components/InvoicesToolbar'
import { businessToday } from './invoice-format'
import { comparePeriods, previousRange } from './invoice-kpis'
import { InvoiceForm, type InvoicePrefill } from './InvoiceForm'
import styles from './invoices.module.css'

const PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 300

const VIEW_FILTER: Record<InvoiceView, { status?: 'POSTED' | 'VOIDED', onlyOpen?: boolean, dueState?: 'OVERDUE' | 'DUE_SOON' }> = {
  ALL: {},
  OPEN: { onlyOpen: true },
  OVERDUE: { dueState: 'OVERDUE' },
  DUE_SOON: { dueState: 'DUE_SOON' },
  VOIDED: { status: 'VOIDED' }
}

/** Facturas de proveedor: cuentas por pagar (2205) e IVA descontable. */
export const SupplierInvoicesView = () => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const scope = useRelatedFilter('order')
  const { sendNotification } = useContext(Context)
  const { canOperation, ready, storeId } = useAccess()
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  // Mismo ámbito con que lo escribe el catálogo del proveedor: comercio y usuario de la sesión.
  const catalogPrefillKey = storeId && sessionUserId ? `supplier-catalog-purchase-prefill:${storeId}:${sessionUserId}` : null
  const today = businessToday()
  const canRegister = canOperation('registerSupplierInvoice')
  const canFilterSupplier = canOperation('thirdParties', 'QUERY')
  const canTrend = canOperation('purchaseTrend', 'QUERY')

  const [creating, setCreating] = useState(false)
  const [prefill, setPrefill] = useState<InvoicePrefill | null>(null)
  const [detail, setDetail] = useState<SupplierInvoice | null>(null)
  const [reason, setReason] = useState('')
  const [voidError, setVoidError] = useState('')

  // Tabla: filtros, orden y página en el servidor.
  const [view, setView] = useState<InvoiceView>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [supplierId, setSupplierId] = useState<string | null>(null)
  // Intervalo abierto desde un punto de la tendencia: filtra por la misma fecha contable que agrupa la gráfica.
  const [accountingRange, setAccountingRange] = useState<{ from: string, to: string, label: string } | null>(null)
  const [sort, setSort] = useState<{ sortBy: SupplierInvoiceSortKey | null, sortDir: 'ASC' | 'DESC' }>({ sortBy: null, sortDir: 'DESC' })
  const [page, setPage] = useState(1)
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1) }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput])
  const list = useSupplierInvoices({
    ...VIEW_FILTER[view], purchaseOrderId: scope.id, thirdPartyId: supplierId, search: search || null, accountingFrom: accountingRange?.from ?? null, accountingTo: accountingRange?.to ?? null, sortBy: sort.sortBy, sortDir: sort.sortBy ? sort.sortDir : null, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE
  })
  // Si el total baja (p. ej. tras anular), la página actual se corrige.
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => { if (!list.loading && page > totalPages) {setPage(totalPages)} }, [list.loading, page, totalPages])

  // Indicadores: periodo (tendencia) y saldos a hoy.
  const [range, setRange] = useState<PurchaseTrendRange>(() => ({ from: `${today.slice(0, 8)}01`, to: today, preset: DEFAULT_TREND_PRESET }))
  const [trendSupplier, setTrendSupplier] = useState<PurchaseTrendSupplier | null>(null)
  const trend = usePurchaseTrend(range.from, range.to, trendSupplier?.id)
  // Periodo anterior de igual duración: base de la comparación de compras netas (totales exactos del servidor).
  const prevRange = useMemo(() => previousRange(range), [range])
  const prevTrend = usePurchaseTrend(prevRange.from, prevRange.to, trendSupplier?.id)
  // «Sin compras registradas» vs «periodo sin movimientos»: solo se pregunta si la tendencia sin proveedor quedó vacía.
  // Con la tabla sin filtros basta su total; si no, una consulta de una fila.
  const trendEmpty = canTrend && !trendSupplier && !trend.loading && !trend.errorMessage && !hasTrendMovements(trend.items) && !hasTrendMovements(prevTrend.items)
  const tableUnfiltered = view === 'ALL' && !search && !supplierId && !accountingRange && !scope.id
  const purchasesProbe = useSupplierInvoices({ limit: 1, skip: !trendEmpty || tableUnfiltered })
  const storeHasPurchases = !trendEmpty ? true : tableUnfiltered ? (list.loading ? null : list.total > 0) : (purchasesProbe.loading ? null : purchasesProbe.total > 0)
  const summary = useSupplierInvoiceSummary()
  // Mercancía recibida que aún no tiene factura: el siguiente paso natural de esta pantalla.
  const receiptsSummary = useGoodsReceiptsSummary({}, !canOperation('goodsReceiptsSummary', 'QUERY'))
  const pendingUnits = receiptsSummary.summary?.pendingUnits ?? 0
  const { voidSupplierInvoice, saving } = useSupplierInvoiceMutations()

  // Cada dirección se atiende una sola vez: un cambio de identidad de las dependencias no vuelve a crear el prefill ni reinicia el formulario.
  const handledQuery = useRef<string | null>(null)
  const queryKey = searchParams.toString()

  useEffect(() => {
    if (handledQuery.current === queryKey) {return}
    const thirdPartyId = searchParams.get('supplier')
    const receiptId = searchParams.get('receipt')
    if (thirdPartyId && receiptId) {
      if (canOperation('registerSupplierInvoice')) {
        handledQuery.current = queryKey
        setPrefill({ thirdPartyId, receiptId })
        setCreating(true)
      }
      return
    }
    if (searchParams.get('catalog') !== '1') { handledQuery.current = queryKey; return }
    // Permisos o sesión aún cargando: se decide cuando estén disponibles.
    if (!ready || !catalogPrefillKey) {return}
    handledQuery.current = queryKey
    // Sin permiso no se abre el formulario: se limpia la selección y la dirección.
    const raw = canOperation('registerDirectPurchase') ? sessionStorage.getItem(catalogPrefillKey) : null
    if (raw) {
      try {
        const value = JSON.parse(raw) as { flow?: unknown, thirdPartyId?: unknown, unitIds?: unknown, unit?: { unitType?: unknown, unitId?: unknown, name?: unknown } | null }
        const unit = value.unit
        if (value.flow === 'DIRECT' && unit && (unit.unitType === 'PRODUCT' || unit.unitType === 'EXTRA') && typeof unit.unitId === 'string' && typeof unit.name === 'string') {
          setPrefill({ unit: { unitType: unit.unitType, unitId: unit.unitId, name: unit.name } })
          setCreating(true)
          return
        }
        if (value.flow === 'DIRECT' && typeof value.thirdPartyId === 'string' && Array.isArray(value.unitIds) && value.unitIds.every(id => typeof id === 'string')) {
          setPrefill({ thirdPartyId: value.thirdPartyId, unitIds: value.unitIds as string[] })
          setCreating(true)
          return
        }
      } catch {
        sendNotification({ title: 'No se pudo recuperar la selección', description: 'Abre el formulario de compra directa y agrega los productos nuevamente.', backgroundColor: 'warning' })
      }
    }
    sessionStorage.removeItem(catalogPrefillKey)
    router.replace('/purchases/invoices')
  }, [canOperation, catalogPrefillKey, queryKey, ready, router, searchParams, sendNotification])

  const voidIt = async (invoice: SupplierInvoice) => {
    if (!reason.trim() || saving) {return}
    setVoidError('')
    try {
      const result = await voidSupplierInvoice(invoice.id, reason)
      if (result?.success) {
        sendNotification({ title: 'Factura anulada', description: 'Se revirtieron el asiento y el ajuste de costo. Las existencias no cambiaron.', backgroundColor: 'success' })
        setDetail(null)
        setReason('')
      } else {
        const message = result?.message ?? 'No se pudo anular la factura.'
        // El rechazo se muestra dentro del modal; un aviso global taparía sus acciones en móvil.
        setVoidError(message)
      }
    } catch {
      setVoidError('No se pudo confirmar la anulación. Revisa la conexión y el estado de la factura antes de volver a intentarlo.')
    }
  }

  const openCreate = useCallback(() => setCreating(true), [])
  const guideAction = useMemo(() => (canRegister ? { label: 'Registrar una factura', description: 'De lo recibido o compra directa', onClick: openCreate } : undefined), [canRegister, openCreate])
  const changeView = useCallback((next: InvoiceView) => { setView(next); setPage(1) }, [])
  // Destinos de los accesos de los indicadores: el listado (con su filtro) y la tendencia.
  const listRef = useRef<HTMLDivElement>(null)
  const trendRef = useRef<HTMLDivElement>(null)
  const reveal = (target: HTMLElement | null) => {
    if (!target) {return}
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView?.({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    target.focus({ preventScroll: true })
  }
  const revealedOrder = useRef<string | null>(null)
  useEffect(() => {
    if (!scope.id || list.loading || revealedOrder.current === scope.id) {return}
    revealedOrder.current = scope.id
    reveal(listRef.current)
  }, [list.loading, scope.id])
  const viewFromKpi = (next: InvoiceView) => { scope.remove(); changeView(next); reveal(listRef.current) }
  const filtered = !tableUnfiltered
  const clearFilters = () => { scope.remove(); setView('ALL'); setSearchInput(''); setSearch(''); setSupplierId(null); setAccountingRange(null); setPage(1) }
  // Punto de la tendencia → facturas de ese intervalo (y del proveedor de la gráfica, si lo hay), en «Todas».
  const exploreTrend = (bucket: { from: string, to: string }, label: string) => {
    scope.remove()
    setAccountingRange({ ...bucket, label })
    setSupplierId(trendSupplier?.id ?? null)
    setView('ALL')
    setSearchInput('')
    setSearch('')
    setPage(1)
    reveal(listRef.current)
  }
  const prevReady = !prevTrend.errorMessage && prevTrend.items.length > 0
  const period = useMemo(() => ({
    total: trend.total,
    purchases: trend.purchases,
    credits: trend.credits,
    loading: trend.loading && trend.items.length === 0,
    available: canTrend && !trend.errorMessage,
    range,
    supplierFiltered: Boolean(trendSupplier),
    comparison: prevReady && trend.items.length > 0 ? comparePeriods(trend.total, prevTrend.total, prevRange) : null
  }), [canTrend, prevRange, prevReady, prevTrend.total, range, trend.credits, trend.errorMessage, trend.items.length, trend.loading, trend.purchases, trend.total, trendSupplier])

  return (
    <section className={styles.page}>
      {/* El título lo pone el encabezado global; aquí van la explicación y la acción principal. */}
      <header className={styles.header}>
        <PurchaseGuide current='invoices' pageAction={guideAction} />
        {canRegister && (
          <Button className={styles.primaryAction} iconName='IconPlus' iconSize={16} onClick={() => setCreating(true)} primary type='button'>
            Registrar factura
          </Button>
        )}
      </header>
      {pendingUnits > 0 && (
        <NextStepCallout
          action={canRegister ? { label: 'Registrar su factura', onClick: () => setCreating(true) } : undefined}
          title={pendingUnits === 1 ? '1 unidad recibida espera su factura' : `${pendingUnits} unidades recibidas esperan su factura`}
        >
          Al registrar la factura, el costo de lo que sigue en inventario se ajusta al valor real (lo ya vendido ajusta el costo de ventas) y nace la cuenta por pagar con el proveedor. Elige «Mercancía recibida» en el primer paso.
        </NextStepCallout>
      )}

      <InvoiceKpis
        onShowTrend={canTrend ? () => reveal(trendRef.current) : null}
        onView={viewFromKpi}
        period={period}
        summary={summary.summary}
        summaryError={summary.errorMessage}
        summaryLoading={summary.loading}
        view={view}
      />

      {canTrend && (
        <div className={styles.kpiTarget} ref={trendRef} tabIndex={-1}>
        <PurchaseTrend
          canFilterSupplier={canFilterSupplier}
          onExplore={exploreTrend}
          onRangeChange={setRange}
          onRegisterPurchase={canRegister ? openCreate : undefined}
          onSupplierChange={setTrendSupplier}
          previous={{ ...prevRange, data: prevTrend }}
          range={range}
          storeHasPurchases={storeHasPurchases}
          supplier={trendSupplier}
          today={today}
          trend={trend}
        />
        </div>
      )}

      <div className={styles.kpiTarget} ref={listRef} tabIndex={-1}>
      {scope.id && (
        <RelatedFilter
          description='Facturas vinculadas a las recepciones de esta orden.'
          label={scope.orderLabel}
          onRemove={() => { scope.remove(); setPage(1) }}
        />
      )}
      <InvoicesToolbar
        accountingRange={accountingRange}
        canFilterSupplier={canFilterSupplier}
        onClearAccountingRange={() => { setAccountingRange(null); setPage(1) }}
        loading={list.loading}
        onSearch={setSearchInput}
        onSupplier={id => { setSupplierId(id); setPage(1) }}
        onView={changeView}
        search={searchInput}
        supplierId={supplierId}
        total={list.total}
        view={view}
      />
      </div>

      <InvoicesTable
        canPay={canOperation('paySupplier') && canOperation('supplierPayables', 'QUERY')}
        canRegister={canRegister}
        errorMessage={list.errorMessage}
        filtered={filtered}
        items={list.items}
        loading={list.loading}
        onClearFilters={clearFilters}
        onOpen={setDetail}
        onPage={setPage}
        onRegister={() => setCreating(true)}
        onRetry={() => { void list.refetch() }}
        onSort={(sortBy, sortDir) => { setSort({ sortBy, sortDir }); setPage(1) }}
        page={page}
        pageSize={PAGE_SIZE}
        refreshing={list.refreshing}
        today={today}
        total={list.total}
      />

      {creating && <InvoiceForm onClose={() => {
        setCreating(false)
        if (prefill) {
          if (catalogPrefillKey) {sessionStorage.removeItem(catalogPrefillKey)}
          router.replace('/purchases/invoices')
        }
        setPrefill(null)
      }} prefill={prefill} show />}

      <InvoiceDetail
        canCredit={canOperation('registerSupplierCreditNote')}
        canVoid={canOperation('voidSupplierInvoice')}
        invoice={detail}
        onClose={() => { setDetail(null); setReason(''); setVoidError('') }}
        onReason={value => { setReason(value); setVoidError('') }}
        onVoid={invoice => { void voidIt(invoice) }}
        reason={reason}
        saving={saving}
        today={today}
        voidError={voidError}
      />
    </section>
  )
}
