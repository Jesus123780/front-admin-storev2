'use client'

import {
 classifyRefundError, getRefundFailure, type RefundDisposition, refundErrorCode, type RefundFailure, type RefundScope, refundStockLines, type RequestRefundInput, type SaleRefundView, useCashContext, useGetSalePaymentEvidence, useRefundCashOptions,useSaleRefundAccounting, useSaleRefundLines, useSaleRefunds 
} from 'npm-pkg-hook'
import {
  AlertInfo, formatNumber, InputHooks, NewSelect, ProcessStepper, RefundProductList, SearchBar, StatusTag, type StatusTone, Stepper
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { useSaleVersions } from '../../orders/view/components/ViewOrder/order-version-notice'
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard'
import { PendingRefundsPanel } from './PendingRefundsPanel'
import { cashName, RefundCashPicker } from './RefundCashPicker'
import { RefundFailureAlert } from './RefundFailureAlert'
import {
  buildSteps, clampQuantities, dispositionFor, effectiveSelection, fullRemainingConflicts, fullRemainingSkippedRestock, invalidDispositionLines,
  missingRequirements, pendingRefundAction, reconcileCash, toLineInputs, withStockFailures
} from './refundFlow'
import { RefundActors, RefundHistory } from './RefundHistory'
import {
  describeRefundFailure, type RefundAlert, type RefundAlertAction, STOCK_FAILURE_MESSAGES
} from './refundMessages'
import { formatMinor, parseMinor } from './refundMoney'
import { type RefundResult, RefundResultPanel } from './RefundResultPanel'
import styles from './Refunds.module.css'
import {
  hasElectronicPart, heroMinor, type RefundQuote, RefundSummary
} from './RefundSummary'

/** Largo máximo del motivo (igual que el límite que validaba el textarea nativo). */
const REASON_MAX = 1000

/** Alcances de la devolución en el orden de las pestañas del selector. */
const SCOPES: readonly RefundScope[] = ['SELECTED', 'FULL_REMAINING']
const SCOPE_STEPS = ['Parcial / por artículos', 'Todo lo restante'] as const

const DISPOSITIONS: ReadonlyArray<{ value: RefundDisposition, label: string }> = [
  { value: 'RESTOCK', label: 'A inventario' },
  { value: 'DAMAGED', label: 'Dañado' },
  { value: 'NO_STOCK', label: 'Sin stock gestionado' }
]
/** Condición común de «Todo lo restante»: mismos destinos, con texto pensado para el conjunto. */
const CONDITIONS: Array<{ value: RefundDisposition, label: string }> = [
  { value: 'RESTOCK', label: 'Reintegrar al inventario' },
  { value: 'DAMAGED', label: 'Dañados / no reintegrar' },
  { value: 'NO_STOCK', label: 'Sin inventario gestionado' }
]
const isDisposition = (value: string): value is RefundDisposition => DISPOSITIONS.some(option => option.value === value)

const PAYMENT_LABELS: Readonly<Record<string, string>> = {
  CASH: 'Efectivo', CARD: 'Tarjeta', BANK_TRANSFER: 'Transferencia', DIGITAL_WALLET: 'Billetera digital'
}
const paymentLabel = ({ paymentKind, paymentKinds }: { paymentKind: string, paymentKinds?: string[] }): string =>
  (paymentKinds?.length ? paymentKinds : [paymentKind]).map(kind => PAYMENT_LABELS[kind] ?? 'Otro medio de pago').join(' y ')

/**
 * Estado de la venta respecto a devoluciones, a partir de datos del servidor.
 * @param refunds - Historial de devoluciones.
 * @param remainingMinor - Restante reembolsable.
 * @param confirmedMinor - Ya devuelto.
 * @returns Etiqueta y tono.
 */
function saleStatus (refunds: readonly SaleRefundView[], remainingMinor: string | null, confirmedMinor: string | null): { label: string, tone: StatusTone } {
  if (refunds.some(refund => refund.status === 'PENDING_EXTERNAL')) {return { label: 'Devolución pendiente', tone: 'pending' }}
  if (remainingMinor !== null && parseMinor(remainingMinor) === BigInt(0)) {return { label: 'Devuelta por completo', tone: 'expired' }}
  const confirmed = parseMinor(confirmedMinor)
  if (confirmed !== null && confirmed > BigInt(0)) {return { label: 'Devolución parcial', tone: 'review' }}
  return { label: 'Vendida', tone: 'success' }
}

const CORRECTED_STATUS: { label: string, tone: StatusTone } = { label: 'Corregida', tone: 'expired' }

/** Intento enviado: se conserva (con su llave) hasta verificar su resultado si fue incierto. */
interface Attempt { payload: RequestRefundInput, cashName: string | null, verifiedMissing: boolean }
/** Fallo visible: uno solo a la vez. */
interface FailureState { alert: RefundAlert, marker: RefundFailure | null, message: string }
/** Revisión del efectivo: válida solo para la firma exacta con la que se cotizó. */
interface Review extends RefundQuote { signature: string }

/** Campo del preview que bloquea la venta (tolerante mientras el tipo compilado de npm-pkg-hook no lo traiga). */
interface PreviewPending { saleReference: string, pendingRefundId?: string | null }

/** Verificación por llave: exige la venta para que el servidor espere a un escritor en curso (contrato nuevo de npm-pkg-hook). */
type FindRefundByKey = (idempotencyKey: string, saleReference: string) => Promise<SaleRefundView | null>

const ATTEMPT_LEAVE_MESSAGE = 'Hay un intento de devolución sin verificar. Si cambias de venta sin verificarlo, un nuevo envío podría registrar otra devolución y otra salida de efectivo (duplicado). ¿Descartar el intento y cambiar de venta?'

const localFailure = (title: string, description: string): FailureState =>
  ({ alert: { title, description, type: 'error', actions: [], field: null }, marker: null, message: description })

/** Devoluciones de una venta: productos, resumen financiero, caja que entrega y confirmación. */
export default function RefundsPage () {
  const { sendNotification } = useContext(Context)
  const { canOperation, can } = useAccess()
  const canViewEmployees = can('employees', 'read')
  const canRequest = canOperation('requestSaleRefund')
  const canConfirm = canOperation('confirmExternalSaleRefund')
  const canCancel = canOperation('cancelSaleRefund')
  const [saleReference, setSaleReference] = useState('')
  const [searched, setSearched] = useState('')
  const [reason, setReason] = useState('')
  const [scope, setScope] = useState<RefundScope>('SELECTED')
  const [defaultDisposition, setDefaultDisposition] = useState<RefundDisposition>('RESTOCK')
  const [quantities, setQuantities] = useState<Readonly<Record<string, number>>>({})
  const [dispositions, setDispositions] = useState<Readonly<Record<string, RefundDisposition>>>({})
  const [cashSessionId, setCashSessionId] = useState<string | null>(null)
  const [cashLost, setCashLost] = useState(false)
  const [review, setReview] = useState<Review | null>(null)
  const [estimate, setEstimate] = useState<(RefundQuote & { key: string }) | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [failure, setFailure] = useState<FailureState | null>(null)
  const [result, setResult] = useState<RefundResult | null>(null)
  // Líneas que el servidor rechazó por inventario (REFUND_STOCK_*): mensaje por shoppingCartId.
  const [stockFailures, setStockFailures] = useState<Readonly<Record<string, string>>>({})
  const [detailsOpen, setDetailsOpen] = useState(false)
  const cashHeading = useRef<HTMLHeadingElement | null>(null)
  const productsHeading = useRef<HTMLHeadingElement | null>(null)
  const reasonHeading = useRef<HTMLHeadingElement | null>(null)
  const summaryHeading = useRef<HTMLHeadingElement | null>(null)
  const historyHeading = useRef<HTMLHeadingElement | null>(null)

  const {
    preview, refunds, busy, loading, error, refresh, quoteCash, quote: quoteSelection, cashOptions, findRefundByKey, request, confirmExternal, cancel
  } = useSaleRefunds(searched)
  const refundLines = useSaleRefundLines(searched)
  const accounting = useSaleRefundAccounting(searched)
  const cash = preview?.paymentKind === 'CASH'
  const evidenceQuery = useGetSalePaymentEvidence(searched, cash && canOperation('getSalePaymentEvidence', 'QUERY'))
  const evidence = evidenceQuery.error ? null : evidenceQuery.data?.getSalePaymentEvidence ?? null

  const lines = useMemo(() => withStockFailures(refundLines.lines, stockFailures), [refundLines.lines, stockFailures])
  const selection = useMemo(() => effectiveSelection(scope, lines, quantities), [scope, lines, quantities])
  const hasSelection = Object.keys(selection).length > 0
  const items = useMemo(() => scope === 'SELECTED' ? toLineInputs(selection, lines, dispositions) : null, [scope, selection, lines, dispositions])
  // Nunca se envía un destino deshabilitado: la línea queda marcada y el paso Productos bloqueado.
  const invalidLines = scope === 'SELECTED' ? invalidDispositionLines(selection, lines, dispositions) : []
  const fullConflicts = scope === 'FULL_REMAINING' ? fullRemainingConflicts(lines, defaultDisposition) : []
  const skippedRestock = scope === 'FULL_REMAINING' ? fullRemainingSkippedRestock(lines, defaultDisposition) : []
  const previewPending: PreviewPending | null | undefined = preview
  // Una devolución PENDING_EXTERNAL bloquea toda la venta (el servidor rechazaría con REFUND_PENDING_EXISTS).
  const pendingRefundId = previewPending?.pendingRefundId ?? null
  // Regla de dos personas: quien la solicitó no puede confirmarla; el aviso ofrece solo lo que el operador puede hacer.
  const cashContext = useCashContext(pendingRefundId !== null).data?.cashManagementContext
  const actorId = cashContext?.actorId ?? null
  // SUPERADMIN (dueño): exento de la regla de dos personas.
  const superAdmin = cashContext?.isSuperAdmin === true
  const pendingRequester = refunds.find(refund => refund.id === pendingRefundId)?.requestedBy ?? null
  const pendingAction = pendingRefundAction({
    canConfirm, canCancel, isRequester: superAdmin ? false : actorId !== null && pendingRequester !== null ? actorId === pendingRequester : null
  })
  const productsBlocked = pendingRefundId !== null ? `Hay una devolución pendiente de confirmación; ${pendingAction}` : invalidLines.length > 0
    ? `Elige un destino sin reintegro para ${formatNumber(invalidLines.length)} ${invalidLines.length === 1 ? 'producto' : 'productos'}`
    : fullConflicts.length > 0
      ? `${formatNumber(fullConflicts.length)} ${fullConflicts.length === 1 ? 'producto no se puede reintegrar' : 'productos no se pueden reintegrar'} al inventario: en «Condición de los productos» elige «Dañados / no reintegrar» o «Sin inventario gestionado», o usa «Elegir destino por producto»`
      : null
  const cashInput = useMemo(() => cash && searched !== '' && hasSelection
    ? { saleReference: searched, scope, items, defaultDisposition }
    : null, [cash, searched, hasSelection, scope, items, defaultDisposition])
  const cashState = useRefundCashOptions(cashOptions, cashInput)
  const selectedCash = cashState.options?.find(option => option.sessionId === cashSessionId) ?? null
  const noEligibleCash = cashState.options !== null && !cashState.options.some(option => option.eligible)

  const data = { saleReference: searched, scope, items, defaultDisposition, cashSessionId: cash ? cashSessionId : null, reason: reason.trim() }
  const signature = JSON.stringify(data)
  const armed = cash && review !== null && review.signature === signature
  // Estimación de solo lectura: el servidor cotiza al elegir productos y caja. No arma la entrega (eso sigue exigiendo «Revisar»).
  const estimateKey = JSON.stringify({ saleReference: searched, scope, items, defaultDisposition, cashSessionId })
  const canEstimate = cash && searched !== '' && hasSelection && cashSessionId !== null && invalidLines.length === 0 && fullConflicts.length === 0
  useEffect(() => {
    if (!canEstimate) {setEstimate(null); return}
    let cancelled = false
    const timer = setTimeout(() => {
      quoteCash({ saleReference: searched, scope, items, defaultDisposition, cashSessionId })
        .then(result => { if (!cancelled) {setEstimate(result.representable ? { key: estimateKey, amountMinor: result.amountMinor, cashMinor: result.cashMinor, electronicMinor: result.electronicMinor, roundingMinor: result.roundingMinor, taxes: result.taxes } : null)} })
        .catch(() => { if (!cancelled) {setEstimate(null)} })
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEstimate, estimateKey])
  // Tarjeta o transferencia: el servidor también cotiza la selección (importe y desglose fiscal) sin caja ni redondeo.
  const canEstimateExternal = !cash && searched !== '' && hasSelection && invalidLines.length === 0 && fullConflicts.length === 0
  useEffect(() => {
    if (!canEstimateExternal) {setEstimate(null); return}
    let cancelled = false
    const timer = setTimeout(() => {
      quoteSelection({ saleReference: searched, scope, items, defaultDisposition })
        .then(result => { if (!cancelled) {setEstimate({ key: estimateKey, amountMinor: result.amountMinor, cashMinor: result.amountMinor, roundingMinor: null, taxes: result.taxes })} })
        .catch(() => { if (!cancelled) {setEstimate(null)} })
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEstimateExternal, estimateKey])
  const working = busy || quoting || verifying
  const remainingMinor = parseMinor(refundLines.summary?.remainingRefundableMinor)
  const quotedMinor = armed && review !== null ? parseMinor(review.amountMinor) : null
  // Venta devuelta por completo y sin pendientes: no hay devolución nueva que pedir.
  const settled = remainingMinor === BigInt(0) && pendingRefundId === null
  // Corregida: se revirtió por dentro y la devolución del cliente se hace en la venta real (null si no aplica o no se sabe).
  const versions = useSaleVersions(searched, settled)
  const replacedBy = settled ? versions.replacedBy : null
  // La devolución que dejó la venta en cero: quién y cuándo (la confirmada más reciente).
  const lastCompleted = refunds.filter(refund => refund.status === 'COMPLETED')
    .reduce<SaleRefundView | null>((last, refund) => last === null || (refund.confirmedAt ?? '') > (last.confirmedAt ?? '') ? refund : last, null)
  // Preventivo (el servidor decide): una cotización por encima de lo que queda no habilita confirmar.
  const overRemaining = remainingMinor !== null && quotedMinor !== null && quotedMinor > remainingMinor
  const missing = [
    ...(productsBlocked !== null ? [productsBlocked] : []),
    ...missingRequirements({ hasSelection, reason, cash, cashSessionId, unverifiedAttempt: attempt !== null }),
    ...(overRemaining ? ['La selección supera lo que queda por reembolsar'] : [])
  ]

  const { requestLeave, leaveDialog } = useFinancialLeaveGuard({
    busy: working,
    dirty: Boolean(reason.trim() || Object.keys(quantities).length > 0 || attempt)
  })

  // Enlace profundo desde la orden: /finance/refunds?sale=T-123 precarga y busca la venta.
  useEffect(() => {
    const linked = (new URLSearchParams(window.location.search).get('sale') ?? '').trim()
    if (linked && linked.length <= 100) {
      setSaleReference(linked)
      setSearched(linked)
    }
  }, [])

  // La venta cambió (refresco): conserva lo que siga siendo válido, recortado al nuevo máximo.
  useEffect(() => { setQuantities(previous => clampQuantities(previous, lines)) }, [lines])

  // Cada consulta de cajas: se mantiene la elegida solo si sigue elegible; una sola elegible se elige sola.
  useEffect(() => {
    if (cashState.options === null) {return}
    const choice = reconcileCash(cashSessionId, cashState.options)
    if (choice.lost) {setCashLost(true)}
    if (choice.sessionId !== cashSessionId) {setCashSessionId(choice.sessionId)}
  }, [cashState.options, cashSessionId])

  function resetForm () {
    setQuantities({}); setDispositions({}); setReason(''); setReview(null); setStockFailures({})
  }

  function search (reference: string) {
    if (attempt === null && reference !== searched) {
      requestLeave(() => switchSale(reference));
      return;
    }
    if (attempt !== null) {
      // Misma venta: se conserva el intento (y su llave y su fallo); solo se actualizan los datos.
      if (reference === searched) {
        void refreshSale()
        return
      }
      // Otra venta: descartar el intento sin verificarlo puede duplicar la devolución; se pide explícitamente.
      if (!window.confirm(ATTEMPT_LEAVE_MESSAGE)) {return}
    }
    switchSale(reference);
  }

  function switchSale (reference: string) {
    setSearched(reference)
    resetForm()
    setScope('SELECTED'); setCashSessionId(null); setCashLost(false)
    setAttempt(null); setFailure(null); setResult(null); setVerifyError(null)
  }

  async function refreshSale () {
    await Promise.all([refresh(), accounting.refetch()]).catch(() => undefined)
  }

  function focusSection (id: string) {
    const target = { products: productsHeading, reason: reasonHeading, cash: cashHeading, review: summaryHeading }[id]
    target?.current?.focus()
  }

  function focusCash () {
    focusSection('cash')
    void cashState.reload()
  }

  function succeed (refund: SaleRefundView, deliveredBy: string | null) {
    setAttempt(null); setFailure(null); setVerifyError(null)
    setResult({ refund, cashName: deliveredBy })
    // Un segundo clic no puede registrar otra devolución por las unidades restantes.
    resetForm()
    sendNotification({
      title: refund.status === 'COMPLETED' ? 'Devolución confirmada' : 'Devolución solicitada',
      description: refund.status === 'COMPLETED' ? 'El dinero y el inventario se registraron.' : 'Pendiente de comprobar el abono externo.',
      link: noticeLink.sale(refund.saleReference),
      backgroundColor: 'success'
    })
  }

  function fail (caught: unknown, payload: RequestRefundInput | null, deliveredBy: string | null) {
    const marker = getRefundFailure(caught) ?? {
      ...classifyRefundError(refundErrorCode(caught)), operation: 'request' as const, idempotencyKey: payload?.idempotencyKey ?? ''
    }
    const message = caught instanceof Error ? caught.message : ''
    const next: FailureState = { alert: describeRefundFailure(marker, message), marker, message }
    setReview(null)
    if (payload === null && attempt !== null) {
      // Un fallo ajeno al intento (historial) no pisa la alerta del intento por verificar: se avisa aparte.
      sendNotification({ title: next.alert.title, description: next.alert.description, backgroundColor: 'error' })
    } else {
      setFailure(next)
    }
    const stock = refundStockLines(caught)
    if (stock.length > 0 && payload !== null) {
      // Marca exactamente las líneas rechazadas y exige elegir otro destino (no se cambia en silencio).
      setStockFailures(Object.fromEntries(stock.map(line => [line.shoppingCartId, STOCK_FAILURE_MESSAGES[line.reason]])))
      // SELECTED: fija el destino enviado para que quede inválido; FULL_REMAINING lo marca el conflicto del destino común.
      const sent = (payload.items ?? []).filter(item => stock.some(line => line.shoppingCartId === item.shoppingCartId))
      setDispositions(previous => ({ ...previous, ...Object.fromEntries(sent.map(item => [item.shoppingCartId, item.disposition])) }))
      focusSection('products')
    }
    if (marker.operation === 'request' && payload !== null) {
      // Resultado incierto: la llave se conserva hasta verificar. Rechazo definitivo: nada se registró.
      setAttempt(marker.verifyByKey ? { payload, cashName: deliveredBy, verifiedMissing: false } : null)
    }
    if (marker.recovery === 'CHANGE_CASH') {void cashState.reload()}
    if (marker.recovery === 'REFRESH' || marker.kind === 'STATE_STALE') {
      void refreshSale()
      void cashState.reload()
    }
  }

  async function send (payload: RequestRefundInput, deliveredBy: string | null) {
    try {
      succeed(await request(payload), deliveredBy)
    } catch (caught) {
      fail(caught, payload, deliveredBy)
    }
  }

  /** Efectivo: revalida cajas y cotiza antes de armar la entrega. */
  async function reviewCash () {
    if (!cash || cashSessionId === null) {return}
    setQuoting(true)
    setFailure(null)
    try {
      const fresh = await cashState.reload()
      if (fresh === null || reconcileCash(cashSessionId, fresh).sessionId !== cashSessionId) {return}
      const quote = await quoteCash({ saleReference: searched, scope, items, defaultDisposition, cashSessionId })
      if (!quote.representable) {
        setFailure(localFailure('Importe no entregable', 'El efectivo no se puede entregar con las denominaciones de esta caja. Elige otra caja.'))
        return
      }
      setReview({ signature, amountMinor: quote.amountMinor, cashMinor: quote.cashMinor, electronicMinor: quote.electronicMinor, roundingMinor: quote.roundingMinor, taxes: quote.taxes })
    } catch (cause) {
      setFailure(localFailure('No se pudo calcular el efectivo', cause instanceof Error && cause.message ? cause.message : 'Intenta de nuevo.'))
    } finally {
      setQuoting(false)
    }
  }

  function submit () {
    if (!preview || searched === '' || missing.length > 0 || working) {return}
    if (invalidLines.length > 0 || fullConflicts.length > 0) {return}
    if (cash && !armed) {
      void reviewCash()
      return
    }
    const payload: RequestRefundInput = {
      ...data, idempotencyKey: newIdempotencyKey(), expectedCashMinor: cash && review !== null ? review.cashMinor : null
    }
    setFailure(null)
    void send(payload, cash && selectedCash !== null ? cashName(selectedCash) : null)
  }

  async function verify () {
    if (attempt === null) {return}
    setVerifying(true)
    setVerifyError(null)
    try {
      const findByKey: FindRefundByKey = findRefundByKey
      const found = await findByKey(attempt.payload.idempotencyKey, attempt.payload.saleReference)
      if (found !== null) {
        succeed(found, attempt.cashName)
        void refreshSale()
        return
      }
      setAttempt({ ...attempt, verifiedMissing: true })
      setFailure(previous => previous !== null && previous.marker !== null
        ? { ...previous, alert: describeRefundFailure(previous.marker, previous.message, true) }
        : previous)
    } catch (cause) {
      // Con código respondió el servidor: el motivo es suyo, no de la conexión.
      setVerifyError(cause instanceof Error && refundErrorCode(cause) !== null
        ? `No se pudo verificar el estado. ${cause.message}`
        : 'No se pudo verificar el estado. Revisa la conexión y vuelve a intentarlo.')
    } finally {
      setVerifying(false)
    }
  }

  function onFailureAction (action: Exclude<RefundAlertAction, 'GO_TO_CASH'>) {
    if (action === 'CHANGE_CASH') {focusCash(); return}
    if (action === 'RELOAD_CASH') {void cashState.reload(); return}
    if (action === 'VERIFY') {void verify(); return}
    // Reintentar y descartar solo existen después de verificar que no quedó registrada.
    if (attempt === null || !attempt.verifiedMissing) {return}
    if (action === 'RETRY_SAME_KEY') {
      setFailure(null)
      void send(attempt.payload, attempt.cashName)
      return
    }
    setAttempt(null); setFailure(null)
  }

  /** Un cambio del operador retira el fallo que ese cambio corrige (nunca uno con intento por verificar). */
  function clearFailureOn (recoveries: readonly string[]) {
    setFailure(previous => previous !== null && attempt === null && (previous.marker === null || recoveries.includes(previous.marker.recovery)) ? null : previous)
  }

  function onHistoryError (caught: unknown) {
    fail(caught, null, null)
  }

  const fieldFailure = failure?.alert.field === 'products' ? failure : null
  const generalFailure = failure !== null && fieldFailure === null ? failure : null
  const accountingData = accounting.data?.getSaleRefundAccounting ?? null
  const accountingWarnings = accountingData === null
    ? []
    : [
      !accountingData.verified ? 'Evidencia financiera pendiente de conciliación. No uses el neto como valor contable definitivo.' : null,
      !accountingData.kardexVerified ? 'Hay movimientos de stock pendientes de conciliación.' : null,
      accountingData.stockIssues.length > 0 ? `Revisa movimientos de inventario: ${accountingData.stockIssues.join(', ')}` : null
    ].filter((warning): warning is string => warning !== null)
  // Una sola alerta con role=alert (la más importante); el resto se anuncian como status.
  const alerts = [
    error ? 'search' : null,
    failure !== null ? 'failure' : null,
    pendingRefundId !== null ? 'pending' : null,
    cashLost ? 'cashLost' : null,
    cash && noEligibleCash ? 'noCash' : null,
    fullConflicts.length > 0 ? 'fullConflict' : null,
    accountingWarnings.length > 0 ? 'accounting' : null
  ].filter((key): key is string => key !== null)
  const roleFor = (key: string): 'alert' | 'status' => alerts[0] === key ? 'alert' : 'status'

  const steps = buildSteps({
    hasSelection,
    productsBlocked,
    reasonDone: reason.trim() !== '',
    cash,
    cashSessionId,
    noEligibleCash: cash && noEligibleCash,
    completed: result !== null && !hasSelection && reason.trim() === ''
  })
  const actionLabel = busy
    ? 'Procesando…'
    : cash ? (armed ? (hasElectronicPart(review) ? 'Solicitar devolución' : 'Confirmar entrega de efectivo') : (preview?.paymentKinds?.length ?? 0) > 1 ? 'Revisar devolución' : 'Revisar devolución de efectivo') : 'Solicitar devolución externa'
  const formDisabled = working || loading
  // Con un intento sin resolver lo enviado no puede cambiar (Reintentar reenvía attempt.payload); con una pendiente, nada se solicita.
  const editLocked = formDisabled || attempt !== null || pendingRefundId !== null || settled
  const attemptCashMinor = attempt?.payload.expectedCashMinor ?? null
  const lineDispositions = Object.fromEntries(Object.keys(lines).map(id => [id, dispositionFor(lines[id], dispositions[id])]))
  const quote = armed && review !== null ? review : estimate !== null && estimate.key === estimateKey ? estimate : null
  const hero = heroMinor(cash, quote)
  const status = replacedBy !== null ? CORRECTED_STATUS : saleStatus(refunds, refundLines.summary?.remainingRefundableMinor ?? null, accountingData?.confirmedRefundMinor ?? null)

  return <main className={styles.page} aria-busy={loading || working}>
    {leaveDialog}
    {/* Dos columnas desde arriba: trabajo a la izquierda (venta, pasos, productos, historial) y el resumen
        fijo a la derecha, para no dejar la columna derecha vacía bajo la cabecera. */}
    <div className={styles.workspace} data-aside={preview ? 'true' : 'false'}>
    <div className={styles.primaryColumn}>
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>Devolución</h1>
        {preview && <p className={styles.saleChip} aria-label='Venta seleccionada'>
          <span className={styles.saleRef}>{preview.saleReference}</span>
          <span aria-hidden='true'>·</span>
          <span>{paymentLabel(preview)}</span>
          <StatusTag label={status.label} tone={status.tone} size='sm' />
        </p>}
      </div>
      <div className={styles.search}>
        <label htmlFor='saleRefundReference' className={styles.srOnly}>Referencia de venta</label>
        <div className={styles.searchField}>
          <SearchBar
            inputId='saleRefundReference'
            formId='saleRefundForm'
            formAriaLabel='Buscar venta'
            value={saleReference}
            placeholder='Referencia de la venta, p. ej. T-52285375'
            maxLength={100}
            required
            disabled={working}
            width='100%'
            padding='0'
            handleChange={value => { setSaleReference(value) }}
            handleSubmit={value => { search(value.trim()) }}
          />
        </div>
        <button type='submit' form='saleRefundForm' className={styles.secondary} disabled={working}>{preview ? 'Cambiar venta' : 'Buscar venta'}</button>
      </div>
    </header>
    {loading && !preview && <div className={styles.skeleton} role='status' aria-busy='true'>
      <span className={styles.srOnly}>Consultando venta y devoluciones anteriores…</span>
      <span className={styles.skeletonBlock} aria-hidden='true' />
      <span className={styles.skeletonBlock} aria-hidden='true' />
    </div>}
    {error && <AlertInfo type='error' role={roleFor('search')} title='No se pudo consultar la venta' message={error.message} />}
    {searched !== '' && !loading && !error && !preview && <section className={styles.empty} aria-labelledby='refund-empty-heading'>
      <h2 id='refund-empty-heading' className={styles.cardTitle}>No encontramos la venta</h2>
      <p className={styles.help}>Revisa la referencia «{searched}» e inténtalo de nuevo.</p>
    </section>}
    {!preview && !loading && <PendingRefundsPanel canRead={canOperation('getPendingSaleRefunds', 'QUERY')} disabled={working}
      onOpenSale={reference => { setSaleReference(reference); search(reference) }} />}
    {preview && <>
      {/* Devuelta por completo: no hay pasos que seguir; el stepper queda bloqueado con el motivo. */}
      <ProcessStepper steps={settled ? steps.map(step => ({ ...step, status: 'blocked' as const, reason: replacedBy !== null ? `Venta corregida en ${replacedBy}` : 'Venta devuelta por completo' })) : steps}
        ariaLabel='Pasos de la devolución' onSelect={settled ? undefined : focusSection} />
        <section className={styles.products} aria-labelledby='refund-products-heading' aria-busy={refundLines.loading}>
          <h2 id='refund-products-heading' ref={productsHeading} tabIndex={-1} className={styles.cardTitle}>Productos de la venta</h2>
          {/* Alcance y, en «Todo lo restante», la condición común: en la misma fila cuando hay espacio. */}
          <div className={styles.scopeBar}>
            <div className={styles.segmented}>
              <Stepper
                ariaLabel='Tipo de devolución' steps={SCOPE_STEPS} disabled={editLocked}
                active={SCOPES.indexOf(scope)} onClick={index => { setScope(SCOPES[index] ?? 'SELECTED') }}
              />
            </div>
            {scope === 'FULL_REMAINING' && !settled && <div className={styles.condition}>
              <NewSelect
                id='refund-default-disposition' title='Condición de los productos' options={CONDITIONS} value={defaultDisposition}
                optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false} disabled={editLocked}
                onValueChange={value => { if (typeof value === 'string' && isDisposition(value)) {setDefaultDisposition(value)} }} />
            </div>}
          </div>
          {pendingRefundId !== null && <div className={styles.stack}>
            <AlertInfo type='warning' role={roleFor('pending')} title='Hay una devolución pendiente de confirmación'
              message={`${pendingAction.charAt(0).toUpperCase()}${pendingAction.slice(1)} antes de solicitar otra devolución de esta venta.`} />
            <div className={styles.actions}>
              <button type='button' className={styles.secondary} onClick={() => { historyHeading.current?.focus(); historyHeading.current?.scrollIntoView?.({ block: 'start' }) }}>Ir al historial</button>
            </div>
          </div>}
          {fullConflicts.length > 0 && <div className={styles.stack}>
            <AlertInfo type='warning' role={roleFor('fullConflict')}
              title={`${formatNumber(fullConflicts.length)} ${fullConflicts.length === 1 ? 'producto no se puede reintegrar' : 'productos no se pueden reintegrar'} al inventario`}
              message='Con «Todo lo restante» se aplica un solo destino a todos los productos. Cambia «Condición de los productos» a «Dañados / no reintegrar» o «Sin inventario gestionado», o pulsa «Elegir destino por producto» para decidir producto por producto.' />
            <div className={styles.actions}>
              <button type='button' className={styles.secondary} disabled={editLocked} onClick={() => { setScope('SELECTED') }}>Elegir destino por producto</button>
            </div>
          </div>}
          {fieldFailure !== null && <p role={roleFor('failure')} className={styles.fieldError}><strong>{fieldFailure.alert.title}.</strong> {fieldFailure.alert.description}</p>}
          <RefundProductList
            products={refundLines.products}
            lines={lines}
            selection={selection}
            mode={scope}
            disabled={editLocked}
            onChangeQuantity={(id, quantity) => { setQuantities(previous => ({ ...previous, [id]: quantity })); clearFailureOn(['FIX_INPUT', 'REFRESH']) }}
            dispositions={scope === 'SELECTED'
              ? { value: lineDispositions, options: DISPOSITIONS, onChange: (id, value) => { if (isDisposition(value)) {setDispositions(previous => ({ ...previous, [id]: value })); clearFailureOn(['FIX_INPUT'])} } }
              : undefined}
            emptyMessage={refundLines.loading ? 'Cargando productos…' : 'Esta venta no tiene productos para devolver.'}
          />
        </section>
        <div className={styles.historySlot}>
          <RefundHistory refunds={refunds} canConfirm={canConfirm} actorId={actorId} superAdmin={superAdmin} canViewEmployees={canViewEmployees} canCancel={canCancel}
            disabled={formDisabled} confirmExternal={confirmExternal} cancel={cancel} headingRef={historyHeading}
            onError={onHistoryError} onDone={(title, description) => {
              // Confirmada o cancelada: el servidor ya cambió; sin intento propio pendiente, el formulario vuelve a cero.
              if (attempt === null) {resetForm()}
              setFailure(previous => attempt !== null ? previous : null); sendNotification({ title, description, backgroundColor: 'success' }) }} />
        </div>
    </>}
    </div>
    {preview && <>
        <aside className={styles.aside} aria-label='Resumen y confirmación'>
          {result !== null && <RefundResultPanel result={result} onDismiss={() => { setResult(null) }}
            onShowHistory={() => { historyHeading.current?.focus(); historyHeading.current?.scrollIntoView?.({ block: 'start' }) }} />}
          <RefundSummary preview={preview} accounting={accountingData} cash={cash} quote={quote} cashOption={selectedCash}
            summary={refundLines.summary} evidence={evidence} detailsOpen={detailsOpen} headingRef={summaryHeading}
            onToggleDetails={() => { setDetailsOpen(previous => !previous) }} settled={settled} replacedBy={replacedBy} />
          {accountingWarnings.length > 0 && <AlertInfo type='warning' role={roleFor('accounting')} title='Conciliación pendiente' message={accountingWarnings.join(' ')} />}
          {!settled && <section className={styles.panel} aria-labelledby='refund-reason-heading'>
            <h2 id='refund-reason-heading' ref={reasonHeading} tabIndex={-1} className={styles.cardTitle}>Motivo</h2>
            <div className={styles.field}>
              <InputHooks
                aria-label='Motivo de la devolución' as='textarea' name='reason' value={reason} disabled={editLocked} required
                range={{ min: 0, max: REASON_MAX }} placeholder='Por qué el cliente devuelve el producto'
                onChange={event => { setReason(event.target.value.slice(0, REASON_MAX)) }}
              />
            </div>
          </section>}
          {cash && <RefundCashPicker options={cashState.options} loading={cashState.loading} error={cashState.error}
            selectedId={cashSessionId} disabled={editLocked} idle={cashInput === null} alertRole={roleFor('noCash')} headingRef={cashHeading}
            onSelect={id => { setCashSessionId(id); setCashLost(false); clearFailureOn(['CHANGE_CASH']) }} onReload={() => { void cashState.reload() }} />}
          {cashLost && <AlertInfo type='warning' role={roleFor('cashLost')} title='La caja elegida dejó de estar disponible'
            message='Ya no puede entregar este efectivo. Elige otra caja y revisa de nuevo la devolución.' onClose={() => { setCashLost(false) }} closeLabel='Cerrar aviso de caja' />}
          {skippedRestock.length > 0 && <p role='status' className={styles.note}>
            <strong>{formatNumber(skippedRestock.length)} {skippedRestock.length === 1 ? 'producto no volverá' : 'productos no volverán'} al inventario</strong> aunque
            {skippedRestock.length === 1 ? ' podría reintegrarse' : ' podrían reintegrarse'}, por la condición elegida. Si alguno está en buen estado, elige «Reintegrar al inventario» o devuelve por artículos.
          </p>}
          {generalFailure !== null && <RefundFailureAlert alert={generalFailure.alert} role={roleFor('failure')} busy={working} onAction={onFailureAction} />}
          {attempt !== null && <p role='status' className={styles.note}>
            Intento pendiente: {attemptCashMinor !== null
              ? <>entrega de <strong>{formatMinor(attemptCashMinor)}</strong> en efectivo{attempt.cashName !== null ? <> desde {attempt.cashName}</> : null}</>
              : <>devolución externa</>}.
            {' '}Los datos quedan bloqueados hasta resolverlo; «Reintentar» envía exactamente esta solicitud.
          </p>}
          {verifyError !== null && <p role='status' className={styles.fieldError}>{verifyError}</p>}
          <div className={styles.actionBar} role='region' aria-label='Acción principal'>
            <p className={styles.barAmount} aria-hidden='true'>
              <span>El cliente recibirá</span>
              <strong>{hero !== null ? formatMinor(hero) : '—'}</strong>
            </p>
            {armed && review !== null && hasElectronicPart(review) && <p role='status' className={styles.note}>
              Esta venta se pagó con dos medios: <strong>{formatMinor(review.cashMinor)}</strong> vuelven en efectivo y <strong>{formatMinor(review.electronicMinor ?? '0')}</strong> por el medio electrónico.
              {' '}Al solicitarla no sale dinero. Entrega el efectivo cuando otra persona confirme el abono electrónico: ahí se registran las dos partes juntas.
            </p>}
            {armed && review !== null && !hasElectronicPart(review) && <p role='status' className={styles.note}>
              Entrega exactamente <strong>{formatMinor(review.cashMinor)}</strong> en efectivo
              {review.cashMinor !== review.amountMinor ? <> (devolución de {formatMinor(review.amountMinor)}; el efectivo se ajusta a las denominaciones de la caja y al redondeo del cobro original)</> : null}.
              {' '}El siguiente clic registrará la devolución y la salida de caja.
            </p>}
            {replacedBy !== null
              ? <div role='status' className={styles.barStatus}>
                <StatusTag label={CORRECTED_STATUS.label} tone={CORRECTED_STATUS.tone} size='sm' />
                <p className={styles.help}>Esta venta se corrigió. La venta real es {replacedBy}: haz la devolución ahí.</p>
                <button type='button' className={styles.secondary} disabled={working} onClick={() => { setSaleReference(replacedBy); search(replacedBy) }}>Buscar {replacedBy}</button>
              </div>
              : settled
              ? <div role='status' className={styles.barStatus}>
                <StatusTag label='Devuelta por completo' tone='refunded' size='sm' />
                {lastCompleted !== null && <p className={styles.barStatusText}><RefundActors refund={lastCompleted} canViewEmployees={canViewEmployees} /></p>}
                <p className={styles.help}>No queda nada por reembolsar en esta venta.</p>
              </div>
              : canRequest
              ? <>
                <button type='button' className={styles.primary} disabled={formDisabled || missing.length > 0}
                  aria-describedby={missing.length > 0 ? 'refund-missing' : undefined} aria-busy={working} onClick={submit}>{actionLabel}</button>
                {missing.length > 0 && <p id='refund-missing' className={styles.missing}>Falta: {missing.join(' · ')}</p>}
              </>
              : <div className={styles.barStatus}>
                <StatusTag label='Solo consulta' tone='review' size='sm' />
                <p className={styles.help}>Tu rol puede consultar devoluciones, pero no solicitarlas. Pide a un supervisor que la registre.</p>
              </div>}
          </div>
        </aside>
    </>}
    </div>
  </main>
}
