'use client'

import {
 type CancellationDisposition, type RefundDisposition, type SaleCancellationView, useCashContext, useFitScrollParent, useRefundCashOptions,useSaleCancellation, useSaleRefundLines, useSaleRefunds, useStore 
} from 'npm-pkg-hook'
import {
  AlertInfo, CheckboxCube, formatNumber, InputHooks, NewSelect, ProcessStepper, RefundProductList, SearchBar, StatusTag, Stepper
} from 'pkg-components'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { useSaleVersions } from '../../orders/view/components/ViewOrder/order-version-notice'
import { cashName, RefundCashPicker } from '../refunds/RefundCashPicker'
import { RefundFailureAlert } from '../refunds/RefundFailureAlert'
import {
 buildSteps, effectiveSelection, NO_RESTOCK_DISPOSITION, reconcileCash 
} from '../refunds/refundFlow'
import { formatMinor } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard'
import {
  attemptFingerprint, type CancellationAttempt, isStoredAttempt, needsReconciliation, observations,
  PAYMENT_LABELS, retainedCharges, statusOf
} from './cancellationFlow'
import { CancellationFollowUpPanel } from './CancellationFollowUpPanel'
import { CancellationFollowUps } from './CancellationFollowUps'
import { CancellationLedger } from './CancellationLedger'
import local from './CancellationsPage.module.css'
import {
 cancellationHero, type CancellationQuote, CancellationSummary 
} from './CancellationSummary'

const REASON_MAX = 970
const DETAILS_MAX = 3000
const SECTIONS = ['Gestionar venta', 'Pendientes', 'Conciliación'] as const
type Section = 0 | 1 | 2
const DISPOSITIONS: ReadonlyArray<{ value: CancellationDisposition, label: string }> = [
  { value: 'RESTOCK', label: 'A inventario' },
  { value: 'DAMAGED', label: 'Dañado' },
  { value: 'NO_STOCK', label: 'Sin stock gestionado' }
]
const CONDITIONS: Array<{ value: CancellationDisposition, label: string }> = [
  { value: 'RESTOCK', label: 'Reintegrar al inventario' },
  { value: 'DAMAGED', label: 'Dañados / no reintegrar' },
  { value: 'NO_STOCK', label: 'Sin inventario gestionado' }
]
const isDisposition = (value: string): value is CancellationDisposition => DISPOSITIONS.some(option => option.value === value)
/** Medio real del cobro: se distingue «sin cobro» y «varios cobros» de un medio desconocido. */
const paymentLabel = (kind: string | null, confirmed: number | null): string => {
  if (confirmed !== null && confirmed > 1) {return PAYMENT_LABELS.MIXED}
  if (kind !== null) {return PAYMENT_LABELS[kind] ?? kind}
  if (confirmed === 0) {return 'Sin cobro confirmado'}
  return 'Medio sin clasificar'
}

/** La clave del comercio vuelve a montar todo el flujo financiero al cambiar de tenant. */
export default function CancellationsPage () {
  const [store] = useStore()
  if (!store?.idStore) {
    return <main className={styles.page}>
      <section className={styles.empty} aria-labelledby='cancellation-no-store'>
        <h1 id='cancellation-no-store' className={styles.cardTitle}>Cancelaciones de ventas</h1>
        <p className={styles.help}>Selecciona un comercio para consultar sus ventas y cancelaciones.</p>
      </section>
    </main>
  }
  return <CancellationsWorkspace key={store.idStore} storeId={store.idStore} />
}

function CancellationsWorkspace ({ storeId }: { storeId: string }) {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [section, setSection] = useState<Section>(0)
  const [inputReference, setInputReference] = useState('')
  const [reference, setReference] = useState('')
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [defaultDisposition, setDefaultDisposition] = useState<CancellationDisposition>('RESTOCK')
  const [dispositions, setDispositions] = useState<Record<string, CancellationDisposition>>({})
  const [cashSessionId, setCashSessionId] = useState<string | null>(null)
  const [cashLost, setCashLost] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  // Confirmación separada y auditable de los cargos que la cancelación conserva (propina/domicilio).
  const [retainedAcknowledged, setRetainedAcknowledged] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [quote, setQuote] = useState<(CancellationQuote & { key: string }) | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [attempt, setAttempt] = useState<CancellationAttempt | null>(null)
  const [manualClearConfirmed, setManualClearConfirmed] = useState(false)
  const attemptRef = useRef<CancellationAttempt | null>(null)
  const runningRef = useRef(false)
  const [storageReady, setStorageReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const pageRef = useRef<HTMLElement | null>(null)
  const productsHeading = useRef<HTMLHeadingElement | null>(null)
  const reasonHeading = useRef<HTMLHeadingElement | null>(null)
  const cashHeading = useRef<HTMLHeadingElement | null>(null)
  const summaryHeading = useRef<HTMLHeadingElement | null>(null)

  useFitScrollParent(pageRef, '--refund-fit-height')

  // Mismas operaciones que autoriza el servidor (refunds:cancel / refunds:approve) y lectura con auditoría de caja.
  const cashContext = useCashContext()
  const accessData = cashContext.data?.cashManagementContext
  const access = accessData?.storeId === storeId ? accessData : undefined
  const canAudit = access?.enabled === true && access.canAudit
  const actorId = access?.actorId ?? null
  const canMove = access?.enabled === true && canOperation('withdrawPendingSaleCancellation')
  const canApprove = access?.enabled === true && canOperation('confirmExternalSaleCancellation')
  const canExecuteFull = canMove && canApprove

  const sale = useSaleCancellation(reference, { enabled: Boolean(canAudit), sendNotification })
  const view: SaleCancellationView | null = sale.cancellation !== null && sale.cancellation.saleReference === reference ? sale.cancellation : null
  // Corregida: su devolución es interna y lo que se cancela es la venta real (null si no aplica o no se sabe).
  const alreadyRefunded = view?.cancellationStatus === 'ALREADY_REFUNDED'
  const versions = useSaleVersions(view !== null ? reference : '', alreadyRefunded)
  const replacedBy = alreadyRefunded ? versions.replacedBy : null
  // La cancelación total es una devolución de «todo lo restante»: mismas líneas, cajas y cotización que Devolución.
  const refundData = useSaleRefunds(view !== null ? reference : '')
  const refundLines = useSaleRefundLines(view !== null ? reference : '')
  const cash = view?.paymentKind === 'CASH'
  const notes = view !== null ? observations(view) : []
  const isUnpaid = view !== null && view.cancellationStatus === 'NOT_CONCLUDED' && view.historicalState !== 4
  const requestable = view !== null && view.canRequest
  const retained = retainedCharges(view)

  const lines = refundLines.lines
  const selection = useMemo(() => effectiveSelection('FULL_REMAINING', lines, {}), [lines])
  const hasSelection = Object.keys(selection).length > 0
  // Destino por línea: el elegido; si no, la condición común, o «sin reintegro» si la línea no admite RESTOCK.
  const lineDispositions = useMemo(() => Object.fromEntries(Object.keys(selection).map(id => {
    const chosen = dispositions[id] ?? defaultDisposition
    const blocked = (lines[id]?.disabledDispositions ?? []).includes(chosen)
    return [id, blocked && dispositions[id] === undefined ? NO_RESTOCK_DISPOSITION : chosen]
  })) as Record<string, CancellationDisposition>, [selection, dispositions, defaultDisposition, lines])
  // Cotización vigente con parte electrónica: la caja no entrega nada hasta que se confirme ese abono.
  const mixed = cash && quote !== null && (quote.electronicMinor ?? '0') !== '0'
  const invalidLines = Object.entries(lineDispositions).filter(([id, value]) => (lines[id]?.disabledDispositions ?? []).includes(value)).map(([id]) => id)
  const skippedRestock = Object.entries(lineDispositions)
    .filter(([id, value]) => value !== 'RESTOCK' && !(lines[id]?.disabledDispositions ?? []).includes('RESTOCK')).map(([id]) => id)

  const cashInput = useMemo(() => cash && requestable && hasSelection
    ? { saleReference: reference, scope: 'FULL_REMAINING' as const, items: null, defaultDisposition }
    : null, [cash, requestable, hasSelection, reference, defaultDisposition])
  const cashState = useRefundCashOptions(refundData.cashOptions, cashInput)
  const selectedCash = cashState.options?.find(option => option.sessionId === cashSessionId) ?? null
  const noEligibleCash = cashState.options !== null && !cashState.options.some(option => option.eligible)

  useEffect(() => {
    if (cashState.options === null) {return}
    const choice = reconcileCash(cashSessionId, cashState.options)
    if (choice.lost) {setCashLost(true)}
    if (choice.sessionId !== cashSessionId) {setCashSessionId(choice.sessionId)}
  }, [cashState.options, cashSessionId])

  // Efectivo exacto a entregar, cotizado por el servidor como en la devolución real.
  const quoteKey = JSON.stringify({ reference, defaultDisposition, cashSessionId, confirmed: view?.confirmedRefundMinor ?? null })
  const quoteCash = refundData.quoteCash
  useEffect(() => {
    if (!cash || !requestable || cashSessionId === null || reference === '') {setQuote(null); return}
    let alive = true
    const timer = setTimeout(() => {
      quoteCash({ saleReference: reference, scope: 'FULL_REMAINING', items: null, defaultDisposition, cashSessionId })
        .then(result => { if (alive) {setQuote(result.representable ? { key: quoteKey, amountMinor: result.amountMinor, cashMinor: result.cashMinor, electronicMinor: result.electronicMinor } : null)} })
        .catch(() => { if (alive) {setQuote(null)} })
    }, 300)
    return () => { alive = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, cash, requestable])
  const currentQuote = quote !== null && quote.key === quoteKey ? quote : null

  const storageKey = `pos:financial-cancellation:attempt:${storeId}`
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey)
      if (raw) {
        const saved: unknown = JSON.parse(raw)
        if (!isStoredAttempt(saved)) {throw new Error('Invalid financial attempt')}
        attemptRef.current = saved
        setAttempt(saved)
      }
    } catch {
      setStorageError(true)
    } finally {
      setStorageReady(true)
    }
  }, [storageKey])

  // Enlace profundo: /finance/cancellations?sale=T-123. No reemplaza un intento pendiente de otra venta.
  useEffect(() => {
    if (!storageReady) {return}
    const params = new URLSearchParams(window.location.search)
    const linked = (params.get('sale') ?? params.get('saleReference') ?? '').trim()
    if (linked && linked.length <= 100 && (!attemptRef.current || attemptRef.current.reference === linked)) {
      setInputReference(linked)
      setReference(linked)
    }
  }, [storageReady])

  const clearAttempt = useCallback(() => {
    try {
      window.sessionStorage.removeItem(storageKey)
      attemptRef.current = null
      setAttempt(null)
      setManualClearConfirmed(false)
      return true
    } catch {
      sendNotification({ title: 'No se pudo liberar el intento',
        description: 'No fue posible actualizar el almacenamiento local. No inicies otro pago.', backgroundColor: 'error' })
      return false
    }
  }, [sendNotification, storageKey])

  const working = sale.busy || submitting
  const { leaveDialog } = useFinancialLeaveGuard({ busy: working, dirty: Boolean(reason.trim() || details.trim() || attempt) })
  const editLocked = working || attempt !== null || !storageReady || storageError

  function resetForm () {
    setAcknowledged(false); setRetainedAcknowledged(false); setReason(''); setDetails(''); setDispositions({})
  }

  /** Cada acción financiera guarda su payload y su clave ANTES de enviar; si se pierde la respuesta, se reintenta igual. */
  async function runAttempt (requested: CancellationAttempt) {
    if (runningRef.current || sale.busy || !storageReady || storageError) {return}
    const previous = attemptRef.current
    if (previous && attemptFingerprint(previous) !== attemptFingerprint(requested)) {
      sendNotification({ title: 'Hay una operación por verificar',
        description: 'No cambies los datos ni generes otro reembolso. Reintenta exactamente el mismo intento o concilia su resultado.',
        backgroundColor: 'warning' })
      return
    }
    const active = previous ?? requested
    const canPerform = active.action === 'requestFull' || active.action === 'cancelUnpaid'
      ? canExecuteFull
      : active.action === 'confirmExternal' ? canApprove : canMove
    if (!canAudit || !canPerform) {
      sendNotification({ title: 'Permiso insuficiente', description: 'Esta operación requiere los permisos financieros correspondientes.', backgroundColor: 'error' })
      return
    }
    if (!previous) {
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(active))
      } catch {
        setStorageError(true)
        sendNotification({ title: 'No se pudo proteger la operación',
          description: 'No se envió la solicitud: no fue posible guardar la clave de idempotencia.', backgroundColor: 'error' })
        return
      }
      attemptRef.current = active
      setAttempt(active)
    }
    runningRef.current = true
    setSubmitting(true)
    try {
      let result: SaleCancellationView
      switch (active.action) {
        case 'requestFull': result = await sale.requestFull(active.input); break
        case 'confirmExternal': result = await sale.confirmExternal(active.input); break
        case 'withdrawPending': result = await sale.withdrawPending(active.input); break
        case 'cancelUnpaid': result = await sale.cancelUnpaid(active.input); break
        case 'requestManualReview': result = await sale.requestManualReview(active.input); break
      }
      if (needsReconciliation(result, active.reference)) {
        sendNotification({ title: 'Resultado pendiente de conciliación',
          description: 'Se recibió una respuesta, pero no se pudo descartar una operación incompleta. Revisa el estado antes de liberar el intento.',
          backgroundColor: 'warning' })
      } else {
        clearAttempt()
        resetForm()
      }
      void sale.refresh().catch(() => undefined)
    } catch {
      // El hook ya notificó. Un rechazo NO prueba que no se registró: el intento queda guardado.
    } finally {
      runningRef.current = false
      setSubmitting(false)
    }
  }

  /** Acciones sin dinero (recuperar, conciliar, nota crédito): el servidor las decide con compare-and-set. */
  async function runSafe (action: () => Promise<unknown>) {
    if (runningRef.current || sale.busy) {return}
    runningRef.current = true
    setSubmitting(true)
    try { await action() } catch { /* El hook ya notificó el error. */ } finally {
      runningRef.current = false
      setSubmitting(false)
      void sale.refresh().catch(() => undefined)
    }
  }

  function search (next: string) {
    if (!next) {return}
    if (attempt && next !== attempt.reference) {
      sendNotification({ title: 'Intento pendiente',
        description: `Antes de cambiar de venta, verifica el intento pendiente de ${attempt.reference}.`, backgroundColor: 'warning' })
      return
    }
    if (next === reference) {void sale.refresh().catch(() => undefined); return}
    setReference(next)
    setCashSessionId(null)
    setCashLost(false)
    resetForm()
  }

  const missing = [
    ...(!hasSelection ? ['No hay productos pendientes'] : []),
    ...(invalidLines.length > 0 ? [`Elige un destino sin reintegro para ${formatNumber(invalidLines.length)} ${invalidLines.length === 1 ? 'producto' : 'productos'}`] : []),
    ...(reason.trim() === '' ? ['Motivo'] : []),
    ...(cash && cashSessionId === null ? ['Caja que entrega el efectivo'] : []),
    ...(cash && cashSessionId !== null && currentQuote === null ? ['Efectivo cotizado por el servidor'] : []),
    ...(retained !== null && !retainedAcknowledged ? ['Confirmar los cargos que no se devuelven'] : []),
    ...(!acknowledged ? ['Confirmar la revisión'] : []),
    ...(attempt !== null ? ['Resolver el intento pendiente'] : [])
  ]

  function requestFull () {
    if (view === null || !requestable || !canExecuteFull || missing.length > 0) {return}
    void runAttempt({
      action: 'requestFull',
      reference,
      cashName: selectedCash !== null ? cashName(selectedCash) : null,
      input: {
        saleReference: reference,
        reason: reason.trim(),
        idempotencyKey: newIdempotencyKey(),
        disposition: defaultDisposition,
        // Cada línea pendiente exactamente una vez, como exige el servidor.
        lineDispositions: Object.entries(lineDispositions).map(([shoppingCartId, disposition]) => ({ shoppingCartId, disposition })),
        cashSessionId: cash ? cashSessionId : null,
        expectedCashMinor: cash ? currentQuote?.cashMinor ?? null : null,
        // El servidor exige el importe exacto vigente; si cambió, rechaza sin mover dinero.
        retainedChargesMinor: retained?.totalMinor ?? null
      }
    })
  }

  function cancelUnpaid () {
    if (!isUnpaid || !canExecuteFull || reason.trim() === '' || !acknowledged) {return}
    void runAttempt({ action: 'cancelUnpaid', reference, input: { saleReference: reference, reason: reason.trim(), idempotencyKey: newIdempotencyKey() } })
  }

  function requestManualReview () {
    if (view === null || !canMove || reason.trim() === '' || details.trim() === '') {return}
    void runAttempt({ action: 'requestManualReview', reference,
      input: { saleReference: reference, reason: reason.trim(), details: details.trim(), idempotencyKey: newIdempotencyKey() } })
  }

  const operationActive = view !== null && view.operationPhase !== null && view.operationPhase !== 'WITHDRAWN'
  const steps = buildSteps({
    hasSelection,
    productsBlocked: invalidLines.length > 0 ? 'Hay productos con un destino no permitido' : null,
    reasonDone: reason.trim() !== '',
    cash,
    cashSessionId,
    noEligibleCash: cash && noEligibleCash,
    completed: operationActive
  })
  const status = replacedBy !== null ? { label: 'Corregida', tone: 'expired' as const } : view !== null ? statusOf(view.cancellationStatus) : null
  const hero = view !== null ? cancellationHero({ view, cash, quote: currentQuote, remainingMinor: refundLines.summary?.remainingRefundableMinor ?? null }) : null
  const attemptAlert = attempt !== null
    ? { title: 'Intento financiero pendiente de verificación', type: 'warning' as const, field: null,
      description: `Venta ${attempt.reference}. El último intento pudo registrarse aunque se perdió la respuesta. No generes otra operación: reintenta exactamente los mismos datos o consulta el estado.`,
      actions: ['RETRY_SAME_KEY', 'VERIFY'] as Array<'RETRY_SAME_KEY' | 'VERIFY'> }
    : null
  const focus = (id: string) => {
    const target = { products: productsHeading, reason: reasonHeading, cash: cashHeading, review: summaryHeading }[id]
    target?.current?.focus()
  }

  const header = <header className={styles.header}>
    <div className={styles.titleRow}>
      <h1 className={styles.title}>Cancelación</h1>
      {view !== null && status !== null && <p className={styles.saleChip} aria-label='Venta seleccionada'>
        <span className={styles.saleRef}>{view.saleReference}</span>
        <span aria-hidden='true'>·</span>
        <span>{paymentLabel(view.paymentKind ?? view.charges?.paymentKind ?? null, view.charges?.confirmedCollections ?? null)}</span>
        <StatusTag label={status.label} tone={status.tone} size='sm' />
      </p>}
    </div>
    {section === 0 && <div className={styles.search}>
      <label htmlFor='cancellation-sale-reference' className={styles.srOnly}>Referencia de venta</label>
      <div className={styles.searchField}>
        <SearchBar inputId='cancellation-sale-reference' formId='cancellationSaleForm' formAriaLabel='Buscar venta'
          value={inputReference} placeholder='Referencia de la venta, p. ej. T-52285375' maxLength={100} required
          disabled={working || !canAudit} width='100%' padding='0'
          handleChange={value => { setInputReference(value) }} handleSubmit={value => { search(value.trim()) }} />
      </div>
      <button type='submit' form='cancellationSaleForm' className={styles.secondary} disabled={working || !canAudit}>{view ? 'Cambiar venta' : 'Buscar venta'}</button>
    </div>}
  </header>

  return <main ref={pageRef} className={styles.page} data-fit='true' aria-busy={sale.loading || working}>
    {leaveDialog}
    <div className={`${styles.workspace} ${local.workspace}`} data-aside={section === 0 && view !== null ? 'true' : 'false'}>
      <div className={`${styles.primaryColumn} ${local.primaryColumn}`}>
        {header}
        <nav className={local.sections} aria-label='Secciones de cancelaciones'>
          <Stepper ariaLabel='Secciones de cancelaciones' steps={SECTIONS} active={section} onClick={index => { setSection(index as Section) }} />
        </nav>

        {cashContext.loading && <p role='status' className={styles.help}>Consultando permisos financieros…</p>}
        {cashContext.error && <AlertInfo type='error' title='No se pudo consultar el acceso a caja' message={cashContext.error.message} />}
        {!cashContext.loading && !cashContext.error && !canAudit && <AlertInfo type='warning' title='Sin acceso a cancelaciones'
          message='Este comercio u operador no tiene habilitada la consulta de cancelaciones. Solicita permisos de auditoría financiera.' />}
        {storageError && <AlertInfo type='error' title='Operaciones deshabilitadas'
          message='No se pudo leer el registro local de idempotencia. Se deshabilitaron nuevas operaciones para evitar pagos duplicados.' />}

        {section === 1 && <CancellationFollowUps enabled={Boolean(canAudit)}
          onOpen={next => { setSection(0); setInputReference(next); search(next) }} />}
        {section === 2 && <CancellationLedger enabled={Boolean(canAudit)} />}

        {section === 0 && <>
          {attemptAlert !== null && attempt !== null && <section className={styles.panel} aria-label='Intento financiero sin verificar'>
            <RefundFailureAlert alert={attemptAlert} role='alert' busy={working} onAction={action => {
              if (action === 'RETRY_SAME_KEY') {void runAttempt(attempt)}
              if (action === 'VERIFY') {setInputReference(attempt.reference); setReference(attempt.reference); void sale.refresh().catch(() => undefined)}
            }} />
            <CheckboxCube
              checked={manualClearConfirmed}
              id='cancellation-manual-clear'
              label='Ya concilié esta operación con los registros del servidor y puedo liberar el bloqueo local.'
              onChange={event => { setManualClearConfirmed(event.target.checked) }}
              size='sm'
            />
            <div className={styles.actions}>
              <button type='button' className={styles.secondary} disabled={!manualClearConfirmed || working} onClick={clearAttempt}>Liberar después de conciliar</button>
            </div>
          </section>}

          {reference !== '' && sale.loading && view === null && <div className={styles.skeleton} role='status' aria-busy='true'>
            <span className={styles.srOnly}>Consultando estado, inventario y reembolsos de la venta…</span>
            <span className={styles.skeletonBlock} aria-hidden='true' />
            <span className={styles.skeletonBlock} aria-hidden='true' />
          </div>}
          {reference !== '' && sale.error && <AlertInfo type='error' title='No fue posible consultar la venta' message={sale.error.message} />}
          {reference === '' && <section className={styles.empty} aria-labelledby='cancellation-empty-heading'>
            <h2 id='cancellation-empty-heading' className={styles.cardTitle}>Busca una venta para comenzar</h2>
            <p className={styles.help}>Verás su estado financiero, los productos, el inventario y las operaciones permitidas.</p>
          </section>}

          {view !== null && <>
            {requestable && <ProcessStepper steps={steps} ariaLabel='Pasos de la cancelación' onSelect={focus} />}
            <CancellationFollowUpPanel view={view} actorId={actorId} superAdmin={access?.isSuperAdmin === true} canApprove={canApprove} canMove={canMove} locked={editLocked}
              onConfirmExternal={input => { void runAttempt({ action: 'confirmExternal', reference, input: { ...input, externallyVerified: true, idempotencyKey: newIdempotencyKey() } }) }}
              onWithdraw={input => { void runAttempt({ action: 'withdrawPending', reference, input: { ...input, idempotencyKey: newIdempotencyKey() } }) }}
              onVerifyProvider={input => {
                if (view.operationId === null) {return}
                const operationId = view.operationId
                void runSafe(() => sale.verifyProvider({ operationId, ...input }, reference))
              }}
              onRegisterCreditNote={async input => {
                if (view.operationId === null) {return}
                const operationId = view.operationId
                await runSafe(() => sale.registerCreditNote({ operationId, ...input }, reference))
              }}
              onRecover={recoveryReason => {
                if (view.operationId === null) {return}
                const operationId = view.operationId
                void runSafe(() => sale.recoverStuck({ operationId, reason: recoveryReason }, reference))
              }} />

            <section className={styles.products} aria-labelledby='cancellation-products-heading' aria-busy={refundLines.loading}>
              <h2 id='cancellation-products-heading' ref={productsHeading} tabIndex={-1} className={styles.cardTitle}>Productos de la venta</h2>
              {requestable && <div className={styles.scopeBar}>
                <p className={styles.help}>La cancelación cubre todas las unidades pendientes. Indica qué vuelve al inventario.</p>
                <div className={styles.condition}>
                  <NewSelect id='cancellation-default-disposition' title='Condición de los productos' options={CONDITIONS} value={defaultDisposition}
                    optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false} disabled={editLocked}
                    onValueChange={value => { if (typeof value === 'string' && isDisposition(value)) {setDefaultDisposition(value); setDispositions({}); setAcknowledged(false)} }} />
                </div>
              </div>}
              <RefundProductList
                products={refundLines.products}
                lines={lines}
                selection={requestable ? selection : {}}
                mode='FULL_REMAINING'
                disabled={editLocked || !requestable || !canExecuteFull}
                onChangeQuantity={() => undefined}
                dispositions={requestable
                  ? { value: lineDispositions as Record<string, RefundDisposition>, options: DISPOSITIONS, onChange: (id, value) => { if (isDisposition(value)) {setDispositions(previous => ({ ...previous, [id]: value })); setAcknowledged(false)} } }
                  : undefined}
                emptyMessage={refundLines.loading ? 'Cargando productos…' : 'Esta venta no tiene productos pendientes.'}
              />
            </section>

            {notes.length > 0 && <AlertInfo type='warning' title='Observaciones que requieren atención'
              message={notes.join(' ')} />}
          </>}
        </>}
      </div>

      {section === 0 && view !== null && <aside className={styles.aside} aria-label='Resumen y confirmación'>
        <CancellationSummary view={view} cash={cash} quote={currentQuote} cashOption={selectedCash}
          remainingMinor={refundLines.summary?.remainingRefundableMinor ?? null} detailsOpen={detailsOpen}
          onToggleDetails={() => { setDetailsOpen(previous => !previous) }} headingRef={summaryHeading} replacedBy={replacedBy} />

        {(requestable || isUnpaid || (canMove && !operationActive)) && <section className={styles.panel} aria-labelledby='cancellation-reason-heading'>
          <h2 id='cancellation-reason-heading' ref={reasonHeading} tabIndex={-1} className={styles.cardTitle}>Motivo</h2>
          <div className={styles.field}>
            <InputHooks aria-label='Motivo de la cancelación' as='textarea' name='reason' value={reason} disabled={editLocked} required
              range={{ min: 0, max: REASON_MAX }} placeholder='Por qué se cancela la venta o se pide revisión'
              onChange={event => { setReason(event.target.value.slice(0, REASON_MAX)); setAcknowledged(false) }} />
          </div>
        </section>}

        {cash && requestable && <RefundCashPicker options={cashState.options} loading={cashState.loading} error={cashState.error}
          selectedId={cashSessionId} disabled={editLocked} idle={cashInput === null} alertRole='status' headingRef={cashHeading}
          onSelect={id => { setCashSessionId(id); setCashLost(false); setAcknowledged(false) }} onReload={() => { void cashState.reload() }} />}
        {cashLost && <AlertInfo type='warning' title='La caja elegida dejó de estar disponible'
          message='Ya no puede entregar este efectivo. Elige otra caja.' onClose={() => { setCashLost(false) }} closeLabel='Cerrar aviso de caja' />}
        {requestable && skippedRestock.length > 0 && <p role='status' className={styles.note}>
          <strong>{formatNumber(skippedRestock.length)} {skippedRestock.length === 1 ? 'producto no volverá' : 'productos no volverán'} al inventario</strong> aunque
          {skippedRestock.length === 1 ? ' podría reintegrarse' : ' podrían reintegrarse'}, por el destino elegido.
        </p>}

        {requestable && retained !== null && <div className={`${styles.note} ${styles.retained}`} role='group' aria-labelledby='retained-charges-heading'>
          <p id='retained-charges-heading'><strong>No se devuelve: {retained.items.map(item => `${item.label} ${formatMinor(item.minor)}`).join(' y ')}</strong></p>
          <p className={styles.help}>{retained.explanation} Si el cliente debe recibirlos, no canceles aquí: solicita revisión manual.</p>
          <CheckboxCube
            checked={retainedAcknowledged}
            disabled={editLocked}
            id='cancellation-retained-ack'
            label='Confirmo que estos cargos se conservan y el cliente recibe solo el valor de la mercancía.'
            onChange={event => { setRetainedAcknowledged(event.target.checked) }}
            size='sm'
          />
        </div>}

        {(requestable || isUnpaid) && <CheckboxCube
          checked={acknowledged}
          disabled={editLocked}
          id='cancellation-ack'
          label={cash && !mixed ? 'Revisé los importes y entregaré físicamente el efectivo indicado.'
            : isUnpaid ? 'Confirmo que este pedido no fue cobrado y debe rechazarse.'
              : 'Revisé la venta, los importes, el inventario y el medio de devolución.'}
          onChange={event => { setAcknowledged(event.target.checked) }}
          size='sm'
        />}

        {canMove && !operationActive && (!requestable || retained !== null) && !isUnpaid && <details className={styles.inline}>
          <summary>Solicitar revisión manual</summary>
          <p className={styles.help}>Registra el caso para conciliación sin devolver dinero ni mover inventario.</p>
          <div className={styles.field}>
            <InputHooks aria-label='Detalle para conciliación' as='textarea' name='details' value={details} disabled={editLocked} required
              range={{ min: 0, max: DETAILS_MAX }} placeholder='Cobro, evidencias y problema encontrado'
              onChange={event => { setDetails(event.target.value.slice(0, DETAILS_MAX)) }} />
          </div>
          <button type='button' className={styles.secondary} disabled={editLocked || reason.trim() === '' || details.trim() === ''}
            onClick={requestManualReview}>Solicitar revisión manual</button>
        </details>}

        {(requestable || isUnpaid) && <div className={styles.actionBar} role='region' aria-label='Acción principal'>
          <p className={styles.barAmount} aria-hidden='true'>
            <span>El cliente recibirá</span>
            <strong>{hero !== null ? formatMinor(hero) : '—'}</strong>
          </p>
          {mixed && requestable && currentQuote !== null && <p role='status' className={styles.note}>
            Esta venta se pagó con dos medios: <strong>{formatMinor(currentQuote.cashMinor)}</strong> vuelven en efectivo y <strong>{formatMinor(currentQuote.electronicMinor ?? '0')}</strong> por el medio electrónico.
            {' '}Al solicitarla no sale dinero: entrega el efectivo cuando otra persona confirme el abono electrónico.
          </p>}
          {cash && !mixed && requestable && currentQuote !== null && <p role='status' className={styles.note}>
            Entrega exactamente <strong>{formatMinor(currentQuote.cashMinor)}</strong> en efectivo
            {currentQuote.cashMinor !== currentQuote.amountMinor ? <> (mercancía {formatMinor(currentQuote.amountMinor)}; ajustado al redondeo del cobro y a las denominaciones de la caja)</> : null}.
          </p>}
          {!canExecuteFull
            ? <p className={styles.help}>Se requieren permisos para mover y aprobar operaciones financieras.</p>
            : requestable
              ? <>
                <button type='button' className={styles.primary} disabled={editLocked || missing.length > 0} aria-busy={working}
                  aria-describedby={missing.length > 0 ? 'cancellation-missing' : undefined} onClick={requestFull}>
                  {working ? 'Procesando…' : cash && !mixed ? 'Registrar cancelación en efectivo' : 'Solicitar cancelación total'}
                </button>
                {missing.length > 0 && <p id='cancellation-missing' className={styles.missing}>Falta: {missing.join(' · ')}</p>}
              </>
              : <button type='button' className={styles.primary} disabled={editLocked || reason.trim() === '' || !acknowledged} onClick={cancelUnpaid}>
                Rechazar pedido sin cobro
              </button>}
        </div>}
        {replacedBy !== null && <div role='status' className={styles.barStatus}>
          <p className={styles.help}>Esta venta se corrigió. La venta real es {replacedBy}: si hay que cancelar, hazlo ahí.</p>
          <button type='button' className={styles.secondary} disabled={working} onClick={() => { setInputReference(replacedBy); search(replacedBy) }}>Buscar {replacedBy}</button>
        </div>}
        {replacedBy === null && !requestable && !isUnpaid && !operationActive && <p className={styles.note}>
          La venta no puede cancelarse automáticamente en su estado actual. Revisa las observaciones o solicita revisión manual.
        </p>}
      </aside>}
    </div>
  </main>
}
