'use client'

import {
  newPurchaseRequestKey, type SupplierPaymentInput, useCashContext, useCashRegisters, useCashSessions, useSupplierInvoices, useSupplierPayables, useSupplierPaymentMutations, useSupplierSettlementQuote
} from 'npm-pkg-hook'
import {
  AmountInput, AwesomeModal, Button, getCurrencySymbol, Icon, InputHooks, NewSelect, Stepper, Tooltip
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { Context } from '../../../../context/Context'
import { documentLabel } from '../../invoices/invoice-format'
import { parseMoney } from '../advance-applications'
import {
allocateOne, type Allocation, decimalText, distributeByDueDate, distributeFirst, evaluateAllocation, fromMinor, payInFull
} from '../allocation'
import { ErrorState } from '../components/SectionState'
import { METHOD_LABEL, money } from '../format'
import {
 choiceOf, deliveredOf, needsSettlement, PAYMENT_METHOD_LABEL, paymentMethodOf, type SettlementChoice 
} from '../settlement'
import { AdvanceAcknowledgement } from './AdvanceAcknowledgement'
import { AllocationTable } from './AllocationTable'
import styles from './pay.module.css'
import { PaymentReview } from './PaymentReview'
import { PaymentSummary } from './PaymentSummary'
import { SettlementPanel } from './SettlementPanel'
import {
 SupplierCard, type SupplierChoice, SupplierPicker 
} from './SupplierPicker'

type Method = 'BANK' | 'CASH'
const STEPS = ['1. Proveedor y pago', '2. Distribución', '3. Revisión'] as const
const STEP_DETAILS = 0
const STEP_DISTRIBUTION = 1
const STEP_REVIEW = 2
type MethodOption = { value: Method, label: string, icon: string }
const METHOD_OPTIONS: MethodOption[] = [{ value: 'BANK', label: METHOD_LABEL.BANK, icon: 'IconTransfer' }, { value: 'CASH', label: METHOD_LABEL.CASH, icon: 'IconBanknote' }]
const METHOD_ICON = { BANK: 'IconTransfer', CASH: 'IconBanknote', MIXED: 'IconWallet' } as const
/** Espera antes de consultar las opciones: una consulta por valor escrito, no por tecla. */
const QUOTE_DELAY_MS = 300
/** Límite del backend por pago (`PURCHASE_PAYMENT_TOO_LARGE`). */
const MAX_INVOICES = 100
const PRIOR_UNCERTAIN_MESSAGE = 'El intento anterior pudo haberse registrado: verifica en el historial antes de pagar de nuevo.'
const UNCERTAIN_MESSAGE = 'No sabemos si el pago quedó registrado. Los datos quedan bloqueados: reintenta (se envía el mismo pago con la misma clave y el servidor no lo duplica) o cierra y verifica en el historial antes de registrar otro.'

interface PayDialogProps {
  show: boolean
  onClose: () => void
  /** Hay un intento cuyo resultado no se conoce (al cerrar en estado incierto o si su reintento falla): refrescar historial y saldos. */
  onUncertainOutcome?: () => void
  /** Proveedor preseleccionado desde una fila de la tabla. */
  initialSupplier?: SupplierChoice | null
  /** Factura que se quiere pagar: propone su saldo como valor y lo abona a ella primero. */
  initialInvoiceId?: string | null
}

/**
 * Pago a proveedor en tres pasos: proveedor y datos del pago → distribución entre facturas → revisión y confirmación.
 * Sin facturas abiertas no hay nada que distribuir: del primer paso se pasa directo a la revisión (anticipo).
 * Lo no asignado solo queda como anticipo si se confirma con su motivo; si la caja no puede entregar el valor exacto,
 * hay que elegir cómo pagarlo. El backend vuelve a validar saldos, caja y concurrencia al confirmar;
 * la clave de idempotencia evita duplicados por doble clic o reintento: si un intento queda sin respuesta definitiva,
 * el pago se congela (misma clave y mismos datos) hasta reintentar o cerrar.
 */
export const PayDialog = ({ show, onClose, onUncertainOutcome, initialSupplier = null, initialInvoiceId = null }: PayDialogProps) => {
  const { sendNotification } = useContext(Context)
  const { paySupplier, saving } = useSupplierPaymentMutations()
  const [step, setStep] = useState(0)
  const [supplier, setSupplier] = useState<SupplierChoice | null>(null)
  const [method, setMethod] = useState<Method>('BANK')
  const [sessionId, setSessionId] = useState('')
  const [amount, setAmount] = useState('')
  const [amountKey, setAmountKey] = useState(0)
  const [reference, setReference] = useState('')
  const [bankReference, setBankReference] = useState('')
  /** Cómo se paga un valor que la caja no puede entregar exacto; null sin elegir. Cambiar valor, caja, medio o proveedor la retira. */
  const [choice, setChoice] = useState<SettlementChoice | null>(null)
  const [quotedAmount, setQuotedAmount] = useState('')
  /** Anticipo confirmado, por su valor: si el valor cambia, la confirmación deja de servir. */
  const [acknowledgedMinor, setAcknowledgedMinor] = useState<bigint | null>(null)
  const [advanceReason, setAdvanceReason] = useState('')
  const [allocation, setAllocation] = useState<Allocation>({})
  /** Valor (centavos) con que se propuso el reparto automático; null si el comerciante escribió abonos a mano. */
  const [autoFilledFor, setAutoFilledFor] = useState<bigint | null>(null)
  /** Factura desde la que se abrió el pago; se olvida al cambiar de proveedor. */
  const [targetId, setTargetId] = useState<string | null>(null)
  const targetProposed = useRef(false)
  /** Ya se atendió que la factura elegida desapareció: quien siga desde ahí con un anticipo no se interrumpe otra vez. */
  const targetGone = useRef(false)
  /** Valores que puso el sistema (saldo de la factura elegida o de todas): solo esos se rehacen o se vacían; lo escrito no se pisa. */
  const proposedAmount = useRef<string | null>(null)
  const fullAmount = useRef<string | null>(null)
  /** Una factura del reparto dejó de estar pendiente con el diálogo abierto: se avisa hasta cerrar o cambiar de proveedor. */
  const [invoiceLost, setInvoiceLost] = useState(false)
  /** Facturas del proveedor pedidas al servidor: `loading: false` no basta, Apollo lo da con caché y la red en vuelo. */
  const [confirmation, setConfirmation] = useState<'pending' | 'done' | 'failed'>('pending')
  const [confirmAttempt, setConfirmAttempt] = useState(0)
  const [submitError, setSubmitError] = useState<string | null>(null)
  /** Intento sin respuesta definitiva: se reenvía exactamente este input con esta clave. */
  const [pending, setPending] = useState<{ key: string, input: SupplierPaymentInput } | null>(null)
  const submitting = useRef(false)
  const uncertain = pending !== null
  /** Un reintento con la clave de un intento incierto fue rechazado: el primero pudo registrarse (carrera en el servidor). */
  const [priorUncertain, setPriorUncertain] = useState(false)
  // Con un pago que pudo quedar registrado no se arma otro con clave nueva: solo cerrar y verificar.
  const locked = saving || uncertain || priorUncertain

  useEffect(() => {
    if (!show) {return}
    setPending(null); setPriorUncertain(false)
    setSupplier(initialSupplier); setStep(STEP_DETAILS)
    setMethod('BANK'); setSessionId(''); setAmount(''); setAmountKey(key => key + 1); setReference(''); setAllocation({}); setAutoFilledFor(null); setSubmitError(null); setInvoiceLost(false)
    setBankReference(''); setChoice(null); setAcknowledgedMinor(null); setAdvanceReason('')
    setTargetId(initialInvoiceId); targetProposed.current = false; targetGone.current = false; proposedAmount.current = null; fullAmount.current = null
  }, [show, initialSupplier, initialInvoiceId])

  const thirdPartyId = supplier?.id ?? null
  // Solo se consulta la información del proveedor elegido; al cambiarlo, las respuestas anteriores se descartan por id.
  const payable = useSupplierPayables({ thirdPartyId, limit: 1, skip: !show || !thirdPartyId })
  const invoices = useSupplierInvoices({ thirdPartyId, onlyOpen: true, sortBy: 'dueDate', sortDir: 'ASC', limit: MAX_INVOICES, skip: !show || !thirdPartyId })
  const openInvoices = useMemo(() => (thirdPartyId ? invoices.items.filter(invoice => invoice.thirdPartyId === thirdPartyId) : []), [invoices.items, thirdPartyId])
  const refetchInvoices = useRef(invoices.refetch)
  refetchInvoices.current = invoices.refetch
  // Una consulta por proveedor o factura elegida (y por reintento): sin ella, una caché vacía llevaría el pago directo a anticipo; la respuesta que llega tras cerrar o cambiar de proveedor se ignora.
  useEffect(() => {
    setConfirmation('pending')
    if (!show || !thirdPartyId) {return}
    let ignore = false
    const settle = (next: 'done' | 'failed') => { if (!ignore) {setConfirmation(next)} }
    refetchInvoices.current().then(answer => settle(answer?.data?.supplierInvoices?.success ? 'done' : 'failed'), () => settle('failed'))
    return () => { ignore = true }
  }, [show, thirdPartyId, targetId, confirmAttempt])
  const invoicesLoading = invoices.loading || (thirdPartyId !== null && confirmation === 'pending')
  const invoicesError = invoices.errorMessage ?? (thirdPartyId !== null && confirmation === 'failed' ? 'No se pudo confirmar el saldo de las facturas con el servidor.' : null)
  const retryInvoices = () => setConfirmAttempt(current => current + 1)
  const supplierRow = payable.items.find(row => row.thirdPartyId === thirdPartyId) ?? null

  const cashEnabled = show && method === 'CASH'
  const cashContext = useCashContext(cashEnabled)
  const sessions = useCashSessions(cashEnabled)
  const registers = useCashRegisters(cashEnabled)
  const actorId = cashContext.data?.cashManagementContext?.actorId ?? null
  const registerName = new Map((registers.data?.getCashRegisters ?? []).map(register => [register.id, register.name]))
  // Regla del backend: la caja debe estar abierta y pertenecer a quien registra el pago.
  const mySessions = (sessions.data?.getCashSessions ?? []).filter(session => session.status === 'OPEN' && (actorId === null || session.openedBy === actorId))
  const chosenSession = mySessions.find(session => session.id === sessionId) ?? null
  useEffect(() => { if (method === 'CASH' && !sessionId && mySessions.length === 1) {setSessionId(mySessions[0].id)} }, [method, sessionId, mySessions])

  const requestedMinor = parseMoney(amount)
  const splitNeeded = method === 'CASH' && chosenSession !== null && needsSettlement(requestedMinor, BigInt(chosenSession.roundingUnitMinor))
  useEffect(() => {
    const timer = setTimeout(() => setQuotedAmount(amount), QUOTE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [amount])
  const settlement = useSupplierSettlementQuote(show && splitNeeded && thirdPartyId !== null && chosenSession !== null && quotedAmount === amount
    ? { thirdPartyId, sessionId: chosenSession.id, amount: fromMinor(requestedMinor ?? BigInt(0)) }
    : null)
  // Una opción que dejó de estar disponible (otra persona pagó o sacó efectivo) ya no cuenta como elegida.
  const chosen = splitNeeded && choice !== null && (settlement.quote === null || settlement.quote.options.some(option => option.kind === choice.kind && option.available)) ? choice : null
  const settlementPending = splitNeeded && chosen === null
  const payMethod = paymentMethodOf(method, chosen)
  const result = evaluateAllocation(chosen ? fromMinor(deliveredOf(chosen)) : amount, allocation, openInvoices)
  const cashMinor = chosen ? chosen.cashMinor : payMethod === 'CASH' ? result.amountMinor : null
  const cashAvailable = chosenSession?.expectedBalanceMinor ? BigInt(chosenSession.expectedBalanceMinor) : null
  const cashShort = cashAvailable !== null && cashMinor !== null && cashMinor > cashAvailable
  const detailsReady = result.amountMinor !== null && result.amountMinor > BigInt(0) && !result.formError?.startsWith('El valor') && (method === 'BANK' || Boolean(chosenSession)) && !settlementPending
  /** Un pago mixto es exacto: todo va a facturas. */
  const mixedSurplus = payMethod === 'MIXED' && result.advanceMinor > BigInt(0)
  const advancePending = result.advanceMinor > BigInt(0) && (acknowledgedMinor !== result.advanceMinor || !advanceReason.trim())
  const invoicesReady = !invoicesLoading && !invoicesError
  const canSubmit = !saving && !priorUncertain && (uncertain || (Boolean(supplier) && detailsReady && result.valid && invoicesReady && !mixedSurplus && !advancePending))

  const setAmountProgrammatically = (value: string) => { setAmount(value); setAmountKey(key => key + 1); setChoice(null) }
  const target = targetId === null ? null : openInvoices.find(invoice => invoice.id === targetId) ?? null
  // Con los saldos confirmados por el servidor propone una vez el de la factura elegida. Si después cambia o la factura
  // desaparece, se propone el nuevo o se vacían los abonos: nunca queda un abono huérfano que pase a anticipo.
  useEffect(() => {
    if (targetId === null || !invoicesReady || locked || submitting.current) {return}
    if (!target) {
      if (targetGone.current) {return}
      targetGone.current = true
      // Un valor escrito se conserva; el que salió de los saldos se vacía.
      if (amount !== '' && (amount === proposedAmount.current || amount === fullAmount.current)) {setAmountProgrammatically('')}
      proposedAmount.current = null
      setAllocation({}); setAutoFilledFor(null); setStep(STEP_DETAILS)
      return
    }
    targetGone.current = false
    const first = !targetProposed.current
    targetProposed.current = true
    const balance = decimalText(target.balance)
    if (first ? amount !== '' : proposedAmount.current === null || balance === proposedAmount.current) {return}
    // El comerciante escribió otro valor y el saldo ya no es el propuesto: esa propuesta caduca, aunque vuelva a teclearla.
    if (!first && amount !== proposedAmount.current) { proposedAmount.current = null; return }
    // Abonos escritos a mano: la validación por factura avisa si alguno supera el saldo nuevo.
    if (!first && autoFilledFor === null) {return}
    proposedAmount.current = balance
    setAmountProgrammatically(balance)
    setAllocation({ [target.id]: balance })
    setAutoFilledFor(parseMoney(balance))
    // El valor cambió: se vuelve al primer paso para que se revise antes de registrar.
    setStep(STEP_DETAILS)
  }, [amount, autoFilledFor, invoicesReady, locked, submitError, target, targetId])
  // La misma regla para las demás facturas del reparto: si una desaparece, su abono no pasa a anticipo sin que se revise.
  useEffect(() => {
    if (!invoicesReady || locked || submitting.current) {return}
    const isOpen = (id: string) => openInvoices.some(invoice => invoice.id === id)
    const lost = Object.entries(allocation).some(([id, value]) => id !== targetId && Boolean(parseMoney(value)) && !isOpen(id))
    if (!lost) {return}
    setInvoiceLost(true)
    if (amount !== '' && amount === fullAmount.current) {
      // El total salió de los saldos anteriores: ya no sirve.
      setAmountProgrammatically(''); setAllocation({}); setAutoFilledFor(null)
    } else {
      setAllocation(current => Object.fromEntries(Object.entries(current).filter(([id]) => isOpen(id))))
    }
    setStep(STEP_DETAILS)
  }, [allocation, amount, invoicesReady, locked, openInvoices, submitError, targetId])
  const distribute = (amountMinor: bigint) => (target ? distributeFirst(amountMinor, target.id, openInvoices) : distributeByDueDate(amountMinor, openInvoices))
  /** Con reparto automático los abonos siguen al valor; los escritos a mano no se tocan. */
  const changeAmount = (value: string) => {
    // El campo puede repetir su valor sin que nadie lo edite: solo un importe distinto retira el rechazo anterior.
    if (value !== amount) { setSubmitError(null); setChoice(null) }
    setAmount(value)
    const minor = parseMoney(value) ?? BigInt(0)
    if (autoFilledFor === null || minor === autoFilledFor) {return}
    setAllocation(distribute(minor)); setAutoFilledFor(minor)
  }
  /** El reparto automático sigue a lo que se entregará de verdad; los abonos a mano no se tocan. */
  const choose = (kind: SettlementChoice['kind']) => {
    const option = settlement.quote?.options.find(item => item.kind === kind)
    if (!option || !option.available) {return}
    const next = choiceOf(option)
    setSubmitError(null); setChoice(next)
    if (autoFilledFor !== null) { setAllocation(distribute(deliveredOf(next))); setAutoFilledFor(deliveredOf(next)) }
  }
  const payAllInvoices = () => {
    setSubmitError(null)
    const full = payInFull(openInvoices)
    fullAmount.current = fromMinor(full.totalMinor)
    setAmountProgrammatically(fullAmount.current); setAllocation(full.allocation); setAutoFilledFor(full.totalMinor)
    // El total puede no ser entregable en efectivo: se elige cómo pagarlo en el primer paso.
    if (method === 'CASH' && chosenSession && needsSettlement(full.totalMinor, BigInt(chosenSession.roundingUnitMinor))) {setStep(STEP_DETAILS)}
  }
  const changeSupplier = () => {
    // Un valor tomado de los saldos de este proveedor no sirve para otro.
    if (amount !== '' && (amount === proposedAmount.current || amount === fullAmount.current)) {setAmountProgrammatically('')}
    setTargetId(null); setSupplier(null); setChoice(null); setAcknowledgedMinor(null); setAdvanceReason(''); setSubmitError(null); setInvoiceLost(false); setAllocation({}); setAutoFilledFor(null); setStep(STEP_DETAILS)
  }
  const chooseSupplier = (choice: SupplierChoice) => { setSupplier(choice); setAllocation({}); setSubmitError(null) }
  const close = () => {
    if (saving) {return}
    if (uncertain || priorUncertain) {onUncertainOutcome?.()}
    onClose()
  }
  /**
   * Al entrar a la distribución sin abonos escritos se propone el reparto por vencimiento:
   * así «Registrar pago» paga facturas por defecto y el anticipo solo nace si el comerciante lo deja a propósito.
   * Si el valor cambió después de un reparto automático (y no hubo abonos a mano), se vuelve a repartir.
   */
  const enterDistribution = () => {
    const nothingAssigned = Object.values(allocation).every(value => !value || !value.trim())
    const staleAuto = autoFilledFor !== null && autoFilledFor !== result.amountMinor
    if ((nothingAssigned || staleAuto) && result.amountMinor !== null && openInvoices.length > 0) {
      setAllocation(distribute(result.amountMinor)); setAutoFilledFor(result.amountMinor)
    }
    // Sin facturas abiertas no se obliga a pasar por una distribución vacía.
    setStep(invoicesReady && openInvoices.length === 0 ? STEP_REVIEW : STEP_DISTRIBUTION)
  }
  const canReview = Boolean(supplier) && detailsReady && result.valid && invoicesReady && !mixedSurplus
  const hasDistribution = openInvoices.length > 0 || !invoicesReady
  const goTo = (target: number) => {
    if (locked) {return}
    if (target === STEP_DETAILS) { setStep(STEP_DETAILS); return }
    if (!supplier || !detailsReady || invoicesLoading) {return}
    if (target === STEP_DISTRIBUTION) { if (step === STEP_REVIEW && hasDistribution) {setStep(STEP_DISTRIBUTION)} else {enterDistribution()} return }
    // Desde el primer paso se entra por la distribución (propone el reparto); sin facturas, llega directo a la revisión.
    if (step === STEP_DETAILS) { enterDistribution(); return }
    if (canReview) {setStep(STEP_REVIEW)}
  }
  // Qué falta para avanzar, dicho junto al botón bloqueado.
  const blockReason = locked || !supplier ? null
    : step === STEP_DETAILS
      ? result.amountMinor === null || result.amountMinor <= BigInt(0) ? 'Escribe el valor del pago'
        : method === 'CASH' && !chosenSession ? 'Elige la caja de donde sale el efectivo'
          : settlementPending ? 'Elige cómo pagar la diferencia de efectivo'
            : invoicesLoading ? 'Cargando facturas pendientes…' : null
      : step === STEP_DISTRIBUTION && !canReview
        ? !invoicesReady ? 'No se pudieron cargar las facturas' : Object.keys(result.rowErrors).length > 0 ? 'Corrige los abonos marcados' : mixedSurplus ? 'Un pago con dos medios debe ir completo a facturas' : result.formError
        : step === STEP_REVIEW && canReview && advancePending ? 'Confirma el anticipo y escribe el motivo' : null
  const goBack = () => setStep(step === STEP_REVIEW && hasDistribution ? STEP_DISTRIBUTION : STEP_DETAILS)
  // El texto del botón anticipa qué se registrará: pago a facturas, anticipo o ambos.
  const submitLabel = saving ? 'Registrando…'
    : uncertain ? 'Reintentar pago'
      : result.appliedMinor === BigInt(0) && result.advanceMinor > BigInt(0) ? `Registrar anticipo de ${money(fromMinor(result.advanceMinor))}`
        : result.advanceMinor > BigInt(0) ? 'Registrar pago y anticipo'
          : 'Registrar pago'

  const submit = async () => {
    if (!canSubmit || submitting.current) {return}
    let attempt = pending
    if (!attempt) {
      if (!supplier) {return}
      attempt = {
        key: newPurchaseRequestKey(),
        input: {
          thirdPartyId: supplier.id, method: payMethod, amount: fromMinor(result.amountMinor ?? BigInt(0)), sessionId: payMethod === 'BANK' ? null : sessionId,
          reference: reference.trim() || null, applications: result.applications,
          ...(payMethod === 'MIXED' && chosen ? { cashAmount: fromMinor(chosen.cashMinor), bankReference: bankReference.trim() || null } : {}),
          ...(result.advanceMinor > BigInt(0) ? { advance: { amount: fromMinor(result.advanceMinor), reason: advanceReason.trim() } } : {})
        }
      }
    }
    submitting.current = true
    setSubmitError(null)
    try {
      const response = await paySupplier(attempt.key, attempt.input)
      if (!response) { setPending(attempt); setSubmitError(UNCERTAIN_MESSAGE); return }
      // Respuesta definitiva del servidor: el siguiente intento lleva clave nueva.
      setPending(null)
      if (!response.success && pending) { setPriorUncertain(true); onUncertainOutcome?.() }
      // El rechazo puede venir de un saldo o un efectivo que cambió: las opciones se piden de nuevo.
      if (!response.success && splitNeeded) {void settlement.refetch()}
      if (!response.success) { setSubmitError(`${pending ? 'El reintento no se registró' : 'El pago no se registró'}: ${response.message ?? 'el servidor lo rechazó'}`); return }
      sendNotification({
        title: `Pago #${response.payment?.number ?? ''} registrado`,
        description: `Aplicado ${money(response.payment?.applied ?? '0')} · anticipo ${money(response.payment?.unapplied ?? '0')}`,
        backgroundColor: 'success'
      })
      onClose()
    } catch (error) {
      // Sin respuesta: el pago pudo o no registrarse. Se conserva la clave y se bloquea la edición.
      setPending(attempt)
      setSubmitError(`${error instanceof Error && /fetch/i.test(error.message) ? 'Se perdió la conexión con el servidor.' : 'No se pudo confirmar el pago.'} ${UNCERTAIN_MESSAGE}`)
    } finally {
      submitting.current = false
    }
  }

  const footer = (
    <div className={styles.footer}>
      <Button disabled={saving} onClick={close} type='button'>{uncertain || priorUncertain ? 'Cerrar y verificar' : 'Cancelar'}</Button>
      <div className={styles.footerRight}>
        {blockReason && <p aria-live='polite' className={styles.blockReason}><Icon color='currentColor' icon='IconInfo' size={14} />{blockReason}</p>}
        {step > STEP_DETAILS && <Button disabled={locked} onClick={goBack} type='button'>Atrás</Button>}
        {step === STEP_DETAILS && supplier && <Button disabled={!detailsReady || invoicesLoading} onClick={enterDistribution} primary type='button'>Continuar</Button>}
        {step === STEP_DISTRIBUTION && <Button disabled={!canReview} onClick={() => setStep(STEP_REVIEW)} primary type='button'>Revisar pago</Button>}
        {step === STEP_REVIEW && <Button disabled={!canSubmit} onClick={() => { void submit() }} primary type='button'>{submitLabel}</Button>}
      </div>
    </div>
  )

  return (
    <AwesomeModal
      btnCancel={false} btnConfirm={false} customHeight='auto' footer={false} header onHide={close}
      padding={0} preventClose={saving} show={show} size={styles.dialog} title='Pagar a proveedor'
    >
      <div className={styles.body}>
        <Stepper active={step} ariaLabel='Pasos del pago' compact disabled={locked} mode='line' onClick={goTo} steps={STEPS} />

        <div className={(step === STEP_DETAILS && !supplier) || step === STEP_REVIEW ? styles.single : styles.layout}>
          <div className={styles.main}>
            {step === STEP_DETAILS && !supplier && <SupplierPicker onSelect={chooseSupplier} />}

            {step !== STEP_REVIEW && supplier && (
              <SupplierCard
                choice={supplier}
                disabled={locked}
                failed={Boolean(payable.errorMessage)}
                loading={payable.loading}
                onChange={changeSupplier}
                payable={supplierRow}
              />
            )}
            {supplier && payable.errorMessage && <ErrorState message={payable.errorMessage} networkError={payable.networkError} onRetry={() => { void payable.refetch() }} retrying={payable.loading} />}
            {supplier && step !== STEP_REVIEW && supplierRow && supplierRow.expenseCount > 0 && (
              <p className={styles.hint} role='note'>{supplierRow.expenseCount} gasto(s) a crédito de este proveedor se pagan desde Gastos; un pago aquí no los cancela.</p>
            )}
            {supplier && priorUncertain && <p className={styles.warning} role='alert'>{PRIOR_UNCERTAIN_MESSAGE}</p>}
            {supplier && invoicesError && <ErrorState message={invoicesError} onRetry={retryInvoices} retrying={invoicesLoading} />}

            {supplier && step !== STEP_REVIEW && submitError && <p className={styles.warning} role='alert'>{submitError}</p>}
            {supplier && invoiceLost && (
              <p className={styles.warning} role='alert'>Una factura de este reparto ya no aparece entre las pendientes; puede que ya esté pagada. Revisa el valor: lo que no cubra facturas queda como anticipo.</p>
            )}
            {step === STEP_DETAILS && supplier && target && invoicesReady && (
              <p className={`${styles.hint} ${styles.withIcon}`} role='status'><Icon color='currentColor' icon='IconInvoice' size={14} />Vas a pagar la factura {documentLabel(target.docPrefix, target.docNumber)}: saldo {money(target.balance)}. Si pagas menos, queda como abono.</p>
            )}
            {supplier && targetId !== null && !target && invoicesReady && (
              <p className={styles.warning} role='alert'>{invoices.total > openInvoices.length
                ? `Este proveedor tiene ${invoices.total} facturas pendientes y aquí se muestran ${openInvoices.length}; la que elegiste no está entre ellas. Búscala en el listado de facturas antes de continuar.`
                : 'La factura que elegiste no aparece entre las pendientes de este proveedor; puede que ya esté pagada. Revisa antes de continuar.'}</p>
            )}

            {step === STEP_DETAILS && supplier && (
              <div className={styles.fields}>
                <NewSelect<MethodOption>
                  autoSelectDefault={false}
                  density='compact'
                  disabled={locked}
                  getOptionLabel={option => option.label}
                  getOptionValue={option => option.value}
                  name='payment-method'
                  onValueChange={(value: unknown) => { const next = String(value ?? 'BANK') as Method; setMethod(next); setChoice(null); if (next === 'BANK') {setSessionId('')} }}
                  options={METHOD_OPTIONS}
                  renderOption={option => <span className={styles.withIcon}><Icon color='currentColor' icon={option.icon} size={16} />{option.label}</span>}
                  required
                  title='Medio de pago'
                  value={method}
                />
                <div className={styles.amountField}>
                  <AmountInput
                    allowDecimals
                    allowNegativeValue={false}
                    decimalScale={2}
                    decimalsLimit={2}
                    defaultValue={amount || undefined}
                    density='compact'
                    disabled={locked}
                    id='payment-amount'
                    key={amountKey}
                    label='Valor del pago*'
                    name='payment-amount'
                    onValueChange={(value: string | number | undefined) => changeAmount(decimalText(value))}
                    prefix={getCurrencySymbol()}
                  />
                  {openInvoices.length > 0 && invoicesReady && (
                    <Tooltip portal position='top' text='Escribe como valor del pago lo que falta por pagar de todas las facturas abiertas y las deja pagadas por completo.'>
                      <button className={styles.inlineAction} disabled={locked} onClick={payAllInvoices} type='button'>
                        <Icon color='currentColor' icon='IconInvoice' size={14} />
                        Usar saldo de facturas ({money(fromMinor(payInFull(openInvoices).totalMinor))})
                      </button>
                    </Tooltip>
                  )}
                </div>
                {method === 'CASH' && (
                  <div className={styles.cashField}>
                    {(sessions.error || cashContext.error) && <ErrorState message={(sessions.error ?? cashContext.error)?.message ?? ''} onRetry={() => { void sessions.refetch(); void cashContext.refetch() }} retrying={sessions.loading} />}
                    {!sessions.loading && !sessions.error && mySessions.length === 0
                      ? <p className={styles.warning} role='alert'>No tienes una caja abierta. Abre tu caja en Finanzas › Caja para pagar en efectivo, o usa transferencia.</p>
                      : (
                        <NewSelect
                          autoSelectDefault={false}
                          density='compact'
                          disabled={locked || sessions.loading}
                          getOptionLabel={(option: { label: string }) => option.label}
                          getOptionValue={(option: { value: string }) => option.value}
                          loading={sessions.loading}
                          name='payment-session'
                          onValueChange={(value: unknown) => { setSessionId(String(value ?? '')); setChoice(null) }}
                          options={mySessions.map(session => ({ value: session.id, label: `${registerName.get(session.registerId) ?? 'Caja'} · ${session.businessDate}` }))}
                          placeholder='Selecciona tu caja abierta'
                          required
                          title='Caja de donde sale el efectivo'
                          value={sessionId}
                        />
                      )}
                    {cashAvailable !== null && (
                      <p className={cashShort ? styles.warning : styles.hint}>
                        Efectivo esperado en caja: {money(cashAvailable)}{cashShort ? '. El pago supera el efectivo esperado; el servidor validará la disponibilidad.' : ''}
                      </p>
                    )}
                  </div>
                )}
                {splitNeeded && (
                  <SettlementPanel disabled={locked} errorMessage={settlement.errorMessage} loading={settlement.loading} onChoose={choose} onRetry={() => { void settlement.refetch() }} quote={settlement.quote} value={chosen?.kind ?? null} />
                )}
                <div className={styles.referenceField}>
                <InputHooks
                  density='compact'
                  disabled={locked}
                  maxLength={200}
                  name='payment-reference'
                  onChange={event => setReference(event.target.value)}
                  title={payMethod === 'MIXED' ? 'Soporte del efectivo' : 'Referencia o soporte'}
                  value={reference}
                />
                <p className={`${styles.hint} ${styles.withIcon}`}><Icon color='currentColor' icon='IconInfo' size={14} />{payMethod === 'BANK' ? 'Número de la transferencia o comprobante bancario.' : 'Recibo o soporte del pago en efectivo (opcional).'}</p>
                </div>
                {payMethod === 'MIXED' && (
                  <div className={styles.referenceField}>
                    <InputHooks density='compact' disabled={locked} maxLength={200} name='payment-bank-reference' onChange={event => setBankReference(event.target.value)} title='Soporte de la transferencia' value={bankReference} />
                    <p className={`${styles.hint} ${styles.withIcon}`}><Icon color='currentColor' icon='IconInfo' size={14} />Número de la transferencia o comprobante bancario.</p>
                  </div>
                )}
                {result.formError?.startsWith('El valor') && <p className={styles.warning} role='alert'>{result.formError}</p>}
              </div>
            )}

            {step === STEP_DISTRIBUTION && (
              <div className={styles.allocation}>
                <div className={styles.allocationHead}>
                  <div className={styles.allocationTitle}>
                    <p className={styles.sectionTitle}>Distribución entre facturas</p>
                    <p className={styles.hint}>Selecciona las facturas y define cuánto quieres abonar.</p>
                  </div>
                  <div aria-label='Acciones de distribución' className={styles.quickActions} role='group'>
                    <Tooltip portal position='top' text='Reparte el valor del pago empezando por la factura que vence primero.'>
                      <Button className={styles.quickPrimary} disabled={locked || openInvoices.length === 0 || result.amountMinor === null} iconName='IconCalendarClock' iconSize={16} onClick={() => { setSubmitError(null); setAllocation(distributeByDueDate(result.amountMinor ?? BigInt(0), openInvoices)); setAutoFilledFor(result.amountMinor) }} size='small' type='button'>Distribuir por vencimiento</Button>
                    </Tooltip>
                    <Tooltip portal position='top' text='Cambia el valor del pago al saldo de todas las facturas y las cubre por completo.'>
                      <Button className={styles.quickSecondary} disabled={locked || openInvoices.length === 0} iconName='IconWallet' iconSize={16} neutral onClick={payAllInvoices} size='small' type='button'>Pagar saldo completo</Button>
                    </Tooltip>
                    <Button className={styles.quickGhost} disabled={locked || Object.keys(allocation).length === 0} iconName='IconFilterOff' iconSize={16} neutral onClick={() => { setSubmitError(null); setAllocation({}) }} size='small' type='button'>Limpiar</Button>
                  </div>
                </div>
                {!invoicesError && invoicesLoading && openInvoices.length === 0 && <p className={styles.hint} role='status'>Cargando facturas pendientes…</p>}
                {invoicesReady && openInvoices.length === 0 && (
                  <p className={styles.hint} role='status'>Este proveedor no tiene facturas pendientes: todo el valor quedará como anticipo.</p>
                )}
                {openInvoices.length > 0 && (
                  <AllocationTable
                    allocation={allocation}
                    disabled={locked}
                    invoices={openInvoices}
                    onChange={(invoiceId, value) => { setSubmitError(null); setAutoFilledFor(null); setAllocation(current => ({ ...current, [invoiceId]: value })) }}
                    onToggle={(invoice, checked) => { setSubmitError(null); setAutoFilledFor(null); setAllocation(current => {
                      if (!checked) { const next = { ...current }; delete next[invoice.id]; return next }
                      return { ...current, [invoice.id]: allocateOne(invoice, current, amount, openInvoices) }
                    }) }}
                    result={result}
                  />
                )}
                {invoices.total > openInvoices.length && <p className={styles.hint}>Se muestran las {openInvoices.length} facturas más próximas a vencer (máximo {MAX_INVOICES} por pago).</p>}
                {result.formError && !result.formError.startsWith('El valor') && <p className={styles.warning} role='alert'>{result.formError}</p>}
                {!result.formError && result.advanceMinor > BigInt(0) && openInvoices.length > 0 && (
                  <p className={`${styles.distributionNote} ${styles.withIcon}`} role='status'>
                    <Icon color='currentColor' icon='IconInfo' size={14} />
                    {result.appliedMinor < payInFull(openInvoices).totalMinor
                      ? `Te quedan ${money(result.advanceMinor)} por distribuir. Lo que no asignes quedará como anticipo y tendrás que confirmarlo.`
                      : `${money(result.advanceMinor)} quedarán como anticipo: las facturas ya quedan cubiertas. Tendrás que confirmarlo.`}
                  </p>
                )}
              </div>
            )}

            {step === STEP_REVIEW && supplier && (
              <>
                <PaymentReview
                  invoices={openInvoices}
                  bankReference={payMethod === 'MIXED' ? bankReference : null}
                  choice={chosen}
                  methodIcon={METHOD_ICON[payMethod]}
                  methodLabel={PAYMENT_METHOD_LABEL[payMethod]}
                  reference={reference}
                  requestedMinor={requestedMinor}
                  result={result}
                  sessionLabel={chosenSession && payMethod !== 'BANK' ? `${registerName.get(chosenSession.registerId) ?? 'Caja'} · ${chosenSession.businessDate}` : null}
                  supplier={supplier}
                />
                {result.advanceMinor > BigInt(0) && !mixedSurplus && (
                  <AdvanceAcknowledgement
                    accepted={acknowledgedMinor === result.advanceMinor}
                    advanceMinor={result.advanceMinor}
                    disabled={locked}
                    onAccept={accepted => setAcknowledgedMinor(accepted ? result.advanceMinor : null)}
                    onReason={setAdvanceReason}
                    reason={advanceReason}
                  />
                )}
                {result.formError && <p className={styles.warning} role='alert'>{result.formError}</p>}
                {submitError && <p className={styles.warning} role='alert'>{submitError}</p>}
              </>
            )}
          </div>

          {supplier && step !== STEP_REVIEW && <PaymentSummary methodIcon={METHOD_ICON[payMethod]} methodLabel={PAYMENT_METHOD_LABEL[payMethod]} result={result} supplierBalance={invoicesReady ? fromMinor(payInFull(openInvoices).totalMinor) : null} />}
        </div>

        {footer}
      </div>
    </AwesomeModal>
  )
}
