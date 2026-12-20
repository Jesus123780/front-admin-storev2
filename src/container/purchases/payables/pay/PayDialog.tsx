'use client'

import {
  newPurchaseRequestKey, type SupplierPaymentInput, useCashContext, useCashRegisters, useCashSessions, useSupplierInvoices, useSupplierPayables, useSupplierPaymentMutations
} from 'npm-pkg-hook'
import {
  AmountInput, AwesomeModal, Button, getCurrencySymbol, InputHooks, NewSelect, Stepper
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { Context } from '../../../../context/Context'
import {
allocateOne,   type Allocation, distributeByDueDate, evaluateAllocation, fromMinor, payInFull
} from '../allocation'
import { ErrorState } from '../components/SectionState'
import { METHOD_LABEL, money } from '../format'
import { AllocationTable } from './AllocationTable'
import styles from './pay.module.css'
import { PaymentSummary } from './PaymentSummary'
import {
 SupplierCard, type SupplierChoice, SupplierPicker 
} from './SupplierPicker'

type Method = 'BANK' | 'CASH'
const STEPS = ['1. Proveedor', '2. Pago', '3. Distribución'] as const
const METHOD_OPTIONS = [{ value: 'BANK', label: METHOD_LABEL.BANK }, { value: 'CASH', label: METHOD_LABEL.CASH }]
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
}

/**
 * Pago a proveedor en tres pasos: proveedor → información del pago → distribución entre facturas.
 * Lo no asignado queda como anticipo. El backend vuelve a validar saldos, caja y concurrencia al confirmar;
 * la clave de idempotencia evita duplicados por doble clic o reintento: si un intento queda sin respuesta definitiva,
 * el pago se congela (misma clave y mismos datos) hasta reintentar o cerrar.
 */
export const PayDialog = ({ show, onClose, onUncertainOutcome, initialSupplier = null }: PayDialogProps) => {
  const { sendNotification } = useContext(Context)
  const { paySupplier, saving } = useSupplierPaymentMutations()
  const [step, setStep] = useState(0)
  const [supplier, setSupplier] = useState<SupplierChoice | null>(null)
  const [method, setMethod] = useState<Method>('BANK')
  const [sessionId, setSessionId] = useState('')
  const [amount, setAmount] = useState('')
  const [amountKey, setAmountKey] = useState(0)
  const [reference, setReference] = useState('')
  const [allocation, setAllocation] = useState<Allocation>({})
  /** Valor (centavos) con que se propuso el reparto automático; null si el comerciante escribió abonos a mano. */
  const [autoFilledFor, setAutoFilledFor] = useState<bigint | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  /** Intento sin respuesta definitiva: se reenvía exactamente este input con esta clave. */
  const [pending, setPending] = useState<{ key: string, input: SupplierPaymentInput } | null>(null)
  const submitting = useRef(false)
  const uncertain = pending !== null
  /** Un reintento con la clave de un intento incierto fue rechazado: el primero pudo registrarse (carrera en el servidor). */
  const [priorUncertain, setPriorUncertain] = useState(false)
  const locked = saving || uncertain

  useEffect(() => {
    if (!show) {return}
    setPending(null); setPriorUncertain(false)
    setSupplier(initialSupplier); setStep(initialSupplier ? 1 : 0)
    setMethod('BANK'); setSessionId(''); setAmount(''); setAmountKey(key => key + 1); setReference(''); setAllocation({}); setAutoFilledFor(null); setSubmitError(null)
  }, [show, initialSupplier])

  const thirdPartyId = supplier?.id ?? null
  // Solo se consulta la información del proveedor elegido; al cambiarlo, las respuestas anteriores se descartan por id.
  const payable = useSupplierPayables({ thirdPartyId, limit: 1, skip: !show || !thirdPartyId })
  const invoices = useSupplierInvoices({ thirdPartyId, onlyOpen: true, sortBy: 'dueDate', sortDir: 'ASC', limit: MAX_INVOICES, skip: !show || !thirdPartyId })
  const openInvoices = useMemo(() => (thirdPartyId ? invoices.items.filter(invoice => invoice.thirdPartyId === thirdPartyId) : []), [invoices.items, thirdPartyId])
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

  const result = evaluateAllocation(amount, allocation, openInvoices)
  const cashAvailable = chosenSession?.expectedBalanceMinor ? BigInt(chosenSession.expectedBalanceMinor) : null
  const cashShort = cashAvailable !== null && result.amountMinor !== null && result.amountMinor > cashAvailable
  const detailsReady = result.amountMinor !== null && result.amountMinor > BigInt(0) && !result.formError?.startsWith('El valor') && (method === 'BANK' || Boolean(chosenSession))
  const invoicesReady = !invoices.loading && !invoices.errorMessage
  const canSubmit = !saving && (uncertain || (Boolean(supplier) && detailsReady && result.valid && invoicesReady))

  const setAmountProgrammatically = (value: string) => { setAmount(value); setAmountKey(key => key + 1) }
  const chooseSupplier = (choice: SupplierChoice) => { setSupplier(choice); setAllocation({}); setSubmitError(null); setStep(1) }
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
      setAllocation(distributeByDueDate(result.amountMinor, openInvoices)); setAutoFilledFor(result.amountMinor)
    }
    setStep(2)
  }
  const goTo = (target: number) => {
    if (locked) {return}
    if (target === 2 && supplier && detailsReady && !invoices.loading) { enterDistribution(); return }
    if (target === 0 || (target === 1 && supplier)) {setStep(target)}
  }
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
          thirdPartyId: supplier.id, method, amount: fromMinor(result.amountMinor ?? BigInt(0)), sessionId: method === 'CASH' ? sessionId : null,
          reference: reference.trim() || null, applications: result.applications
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
      if (!response.success) { setSubmitError(response.message ?? 'No se pudo registrar el pago'); return }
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
      <Button disabled={saving} onClick={close} type='button'>{uncertain ? 'Cerrar y verificar' : 'Cancelar'}</Button>
      <div className={styles.footerRight}>
        {step > 0 && <Button disabled={locked} onClick={() => setStep(step - 1)} type='button'>Atrás</Button>}
        {step === 1 && <Button disabled={!detailsReady || invoices.loading} onClick={enterDistribution} primary type='button'>Continuar</Button>}
        {step === 2 && <Button disabled={!canSubmit} onClick={() => { void submit() }} primary type='button'>{submitLabel}</Button>}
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

        <div className={step === 0 ? styles.single : styles.layout}>
          <div className={styles.main}>
            {step === 0 && <SupplierPicker onSelect={chooseSupplier} />}

            {step > 0 && supplier && (
              <SupplierCard
                choice={supplier}
                disabled={locked}
                failed={Boolean(payable.errorMessage)}
                loading={payable.loading}
                onChange={() => { setSupplier(null); setAllocation({}); setStep(0) }}
                payable={supplierRow}
              />
            )}
            {step > 0 && payable.errorMessage && <ErrorState message={payable.errorMessage} networkError={payable.networkError} onRetry={() => { void payable.refetch() }} retrying={payable.loading} />}
            {step > 0 && supplierRow && supplierRow.expenseCount > 0 && (
              <p className={styles.hint} role='note'>{supplierRow.expenseCount} gasto(s) a crédito de este proveedor se pagan desde Gastos; un pago aquí no los cancela.</p>
            )}
            {step > 0 && priorUncertain && <p className={styles.warning} role='alert'>{PRIOR_UNCERTAIN_MESSAGE}</p>}
            {step > 0 && invoices.errorMessage && <ErrorState message={invoices.errorMessage} onRetry={() => { void invoices.refetch() }} retrying={invoices.loading} />}

            {step === 1 && (
              <div className={styles.fields}>
                <NewSelect
                  autoSelectDefault={false}
                  disabled={locked}
                  getOptionLabel={(option: { label: string }) => option.label}
                  getOptionValue={(option: { value: string }) => option.value}
                  name='payment-method'
                  onValueChange={(value: unknown) => { const next = String(value ?? 'BANK') as Method; setMethod(next); if (next === 'BANK') {setSessionId('')} }}
                  options={METHOD_OPTIONS}
                  required
                  title='Medio de pago'
                  value={method}
                />
                <div className={styles.amountField}>
                  <AmountInput
                    allowDecimals
                    decimalScale={2}
                    decimalsLimit={2}
                    defaultValue={amount || undefined}
                    disabled={locked}
                    id='payment-amount'
                    key={amountKey}
                    label='Valor del pago*'
                    name='payment-amount'
                    onValueChange={(value: string | number | undefined) => setAmount(value === undefined || value === '' ? '' : Number(value).toFixed(2))}
                    prefix={getCurrencySymbol()}
                  />
                  {openInvoices.length > 0 && invoicesReady && (
                    <button className={styles.inlineAction} disabled={locked} onClick={() => { const full = payInFull(openInvoices); setAmountProgrammatically(fromMinor(full.totalMinor)); setAllocation(full.allocation) }} type='button'>
                      Usar saldo de facturas ({money(fromMinor(payInFull(openInvoices).totalMinor))})
                    </button>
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
                          disabled={locked || sessions.loading}
                          getOptionLabel={(option: { label: string }) => option.label}
                          getOptionValue={(option: { value: string }) => option.value}
                          loading={sessions.loading}
                          name='payment-session'
                          onValueChange={(value: unknown) => setSessionId(String(value ?? ''))}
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
                <div className={styles.referenceField}>
                <InputHooks
                  disabled={locked}
                  maxLength={200}
                  name='payment-reference'
                  onChange={event => setReference(event.target.value)}
                  title='Referencia o soporte'
                  value={reference}
                />
                <p className={styles.hint}>{method === 'BANK' ? 'Número de la transferencia o comprobante bancario.' : 'Recibo o soporte del pago en efectivo (opcional).'}</p>
                </div>
                {result.formError?.startsWith('El valor') && <p className={styles.warning} role='alert'>{result.formError}</p>}
              </div>
            )}

            {step === 2 && (
              <div className={styles.allocation}>
                <div className={styles.allocationHead}>
                  <p className={styles.sectionTitle}>Distribución entre facturas</p>
                  <div className={styles.quickActions} role='group' aria-label='Acciones de distribución'>
                    <button className={styles.quick} disabled={locked || openInvoices.length === 0 || result.amountMinor === null} onClick={() => { setAllocation(distributeByDueDate(result.amountMinor ?? BigInt(0), openInvoices)); setAutoFilledFor(result.amountMinor) }} type='button'>Distribuir por vencimiento</button>
                    <button className={styles.quick} disabled={locked || openInvoices.length === 0} onClick={() => { const full = payInFull(openInvoices); setAllocation(full.allocation); setAmountProgrammatically(fromMinor(full.totalMinor)) }} type='button'>Pagar saldo completo</button>
                    <button className={styles.quick} disabled={locked || Object.keys(allocation).length === 0} onClick={() => setAllocation({})} type='button'>Limpiar</button>
                  </div>
                </div>
                {!invoices.errorMessage && invoices.loading && openInvoices.length === 0 && <p className={styles.hint} role='status'>Cargando facturas pendientes…</p>}
                {!invoices.errorMessage && !invoices.loading && openInvoices.length === 0 && (
                  <p className={styles.hint} role='status'>Este proveedor no tiene facturas pendientes: todo el valor quedará como anticipo.</p>
                )}
                {openInvoices.length > 0 && (
                  <AllocationTable
                    allocation={allocation}
                    disabled={locked}
                    invoices={openInvoices}
                    onChange={(invoiceId, value) => { setAutoFilledFor(null); setAllocation(current => ({ ...current, [invoiceId]: value })) }}
                    onToggle={(invoice, checked) => { setAutoFilledFor(null); setAllocation(current => {
                      if (!checked) { const next = { ...current }; delete next[invoice.id]; return next }
                      return { ...current, [invoice.id]: allocateOne(invoice, current, amount, openInvoices) }
                    }) }}
                    result={result}
                  />
                )}
                {invoices.total > openInvoices.length && <p className={styles.hint}>Se muestran las {openInvoices.length} facturas más próximas a vencer (máximo {MAX_INVOICES} por pago).</p>}
                {result.formError && !result.formError.startsWith('El valor') && <p className={styles.warning} role='alert'>{result.formError}</p>}
                {submitError && <p className={styles.warning} role='alert'>{submitError}</p>}
              </div>
            )}
          </div>

          {step > 0 && <PaymentSummary methodLabel={METHOD_LABEL[method]} result={result} supplierBalance={invoicesReady ? fromMinor(payInFull(openInvoices).totalMinor) : null} />}
        </div>

        {footer}
      </div>
    </AwesomeModal>
  )
}
