'use client'

import Link from 'next/link'
import {
  useCashPOS,
  useFinancialPaymentMethods,
  useOpenCashSession,
  usePreviousCashFloat
} from 'npm-pkg-hook'
import {
  CashDenominationCounter,
  countCashMinor,
  emptyCashCount,
  formatCashMinor,
  getGlobalStyle
} from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { openingReferenceRequired } from '../../../finance/cash/cash-opening-validation'
import { assertCashMutationResult, describeCashError } from '../../../finance/cash/cash-operation-result'
import { registerAvailabilityLabel, suggestedRegister } from '../../../finance/cash/cash-register-availability'
import { CashPaymentSetup } from '../../../finance/cash/CashPaymentSetup'
import styles from './styles.module.css'

type Control = ReturnType<typeof useCashPOS>
type Source = 'PREVIOUS_SESSION' | 'TREASURY' | 'OTHER_DOCUMENTED'
type OpeningInput = {
  registerId: string
  selectedPaymentMethodIds: string[]
  details: ReturnType<typeof emptyCashCount>
  source: Source
  previousSessionId: string | null
  reference: string | null
  notes: string | null
  idempotencyKey: string
}

export function CashPOSPanel({
  control,
  disabled = false,
  onOpeningChange
}: {
  control: Control
  disabled?: boolean
  onOpeningChange?: (open: boolean) => void
}) {
  const [opening, setOpening] = useState(false)
  const [pending, setPending] = useState<{ actorId: string; storeId: string; input: OpeningInput } | null>(null)
  const sameOperator = pending?.actorId === control.access?.actorId && pending?.storeId === control.access?.storeId
  const locked = pending !== null
  const running = useRef(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    onOpeningChange?.(opening || locked)
  }, [opening, locked, onOpeningChange])

  useEffect(() => () => onOpeningChange?.(false), [onOpeningChange])

  useEffect(() => {
    if (!control.enabled || !control.known || disabled || locked || opening) {return}
    const active = control.registers.filter(register => register.active)
    if (active.some(register => register.id === control.registerId)) {return}
    const suggested = suggestedRegister(active)
    if (suggested) {control.selectRegister(suggested.id)}
  }, [control.enabled, control.known, control.registerId, control.registers, control.selectRegister, disabled, locked, opening])

  const selected = control.registers.find(r => r.id === control.registerId && r.active)
  const ownOpen = control.session?.status === 'OPEN' && control.session.openedBy === control.access?.actorId
  const activeRegisters = control.registers.filter(register => register.active)
  const allOccupied = activeRegisters.length > 0 && activeRegisters.every(register => register.availability === 'OCCUPIED')
  const canOpenTurn = control.enabled && control.known && !control.session && selected?.availability === 'AVAILABLE'

  if (control.known && !control.enabled) {return null}

  return <section className={styles.panel} aria-label='Caja del punto de venta'>
    <div className={styles.heading}>
      <div>
        <strong>Caja del turno</strong>
        <p role='status' className={styles.status} data-open={ownOpen}>
          {!control.known
            ? 'Consultando caja…'
            : ownOpen
              ? 'Caja abierta · tu sesión'
              : control.session
                ? 'Caja no disponible para cobrar'
                : 'Sin apertura de caja'}
        </p>
      </div>
      <button type='button' className={styles.secondary} disabled={disabled || locked} onClick={() => void control.refresh()}>
        Actualizar
      </button>
    </div>
    <label className={styles.field}>
      Caja física
      <select
        value={control.registerId}
        disabled={disabled || locked || !control.known}
        onChange={e => { setOpening(false); control.selectRegister(e.target.value) }}
      >
        <option value=''>Selecciona una caja</option>
        {activeRegisters.map(r =>
          <option key={r.id} value={r.id}>{r.name} · {r.code} · {registerAvailabilityLabel(r)}</option>
        )}
      </select>
    </label>
    {control.blocking && <p className={styles.notice} role='status'>{control.blocking}</p>}
    {ownOpen && <p className={styles.muted}>Turno {control.session?.businessDate}. Los cobros se registran en esta sesión.</p>}
    {control.known && (allOccupied || activeRegisters.length === 0) && (
      <p className={styles.muted}>
        {allOccupied ? 'Todas las cajas activas están ocupadas. ' : 'No hay cajas físicas activas. '}
        {control.access?.canManage
          ? <Link href='/finance/cash?tab=registers' style={{ color: getGlobalStyle('--color-primary-red') }}>Configura otra caja física</Link>
          : 'Pide que habiliten una caja física o espera a que se libere un turno.'}
      </p>
    )}
    {canOpenTurn && !control.access?.canOpen && (
      <p className={styles.muted}>Tu rol necesita permiso para abrir un turno a tu nombre.</p>
    )}
    {canOpenTurn && control.access?.canOpen && !opening &&
      <button type='button' className={styles.primary} disabled={disabled} onClick={() => setOpening(true)}>
        Abrir caja sin salir de la venta
      </button>
    }
    {opening && selected && control.enabled && control.access?.canOpen &&
      (!pending || (sameOperator && pending.input.registerId === selected.id)) &&
      <OpeningForm
        key={selected.id}
        control={control}
        register={selected}
        disabled={disabled}
        running={running}
        busy={busy}
        setBusy={setBusy}
        attempt={sameOperator ? pending?.input ?? null : null}
        setAttempt={input => {
          const { actorId, storeId } = control.access ?? {}
          if (input && actorId && storeId) {setPending({ actorId, storeId, input })}
          else if (!input) {setPending(current => current?.actorId === actorId && current?.storeId === storeId ? null : current)}
        }}
        onDone={() => { setPending(null); setOpening(false) }}
      />
    }
    {pending && !sameOperator && <p role='status'>
      {control.access
        ? 'Hay una apertura pendiente de confirmar. Vuelve al comercio y al operador que la iniciaron para continuar.'
        : 'Hay una apertura pendiente de confirmar. Espera a que se restablezca la conexión para verificarla.'}
    </p>}
    {(control.access?.canAudit || control.access?.canMove || control.access?.canClose) && <p className={styles.muted}>
      Arqueos, retiros y cierres en{' '}
      <Link style={{ color: getGlobalStyle('--color-primary-red') }} href='/finance/cash'>Gestión de cajas</Link>.
    </p>}
  </section>
}

function OpeningForm({
  control,
  register,
  disabled,
  running,
  busy,
  setBusy,
  attempt,
  setAttempt,
  onDone
}: {
  control: Control
  register: Control['registers'][number]
  disabled: boolean
  running: { current: boolean }
  busy: boolean
  setBusy: (value: boolean) => void
  attempt: OpeningInput | null
  setAttempt: (input: OpeningInput | null) => void
  onDone: () => void
}) {
  const [counts, setCounts] = useState(emptyCashCount)
  const [source, setSource] = useState<Source>('TREASURY')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedPaymentMethodIds, setSelectedPaymentMethodIds] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [open] = useOpenCashSession()
  const previous = usePreviousCashFloat(register.id, !control.session)
  const catalog = useFinancialPaymentMethods(Boolean(control.access?.canRead) && !control.session, false)

  const last = previous.data?.getPreviousCashFloat
  const requiredPrevious = last != null && BigInt(last.retainedMinor) > BigInt(0)
  const actualSource = requiredPrevious ? 'PREVIOUS_SESSION' : source
  const counted = countCashMinor(counts)
  const frozen = busy || attempt !== null

  const available = catalog.data?.getFinancialPaymentMethods ?? []
  const validIds = new Set(available
    .filter(method => method.state === 'active' && method.financialKind !== 'UNKNOWN')
    .map(method => method.payId))
  const paymentSelectionValid = selectedPaymentMethodIds.length > 0 &&
    new Set(selectedPaymentMethodIds).size === selectedPaymentMethodIds.length &&
    selectedPaymentMethodIds.every(id => validIds.has(id))

  const ready = !disabled && control.known && !control.session &&
    !previous.loading && !previous.error && previous.data !== undefined &&
    !catalog.loading && !catalog.error && catalog.data !== undefined
  const meetsMinimum = BigInt(counted) >= BigInt(register.minimumFloatMinor ?? '0')
  const sourceValid = actualSource === 'PREVIOUS_SESSION'
    ? Boolean(last && (last.retainedMinor === counted || notes.trim()))
    : !openingReferenceRequired(actualSource, counted) || Boolean(reference.trim())
  const execute = async () => {
    if (running.current || disabled || !control.known || (!attempt && (!ready || !meetsMinimum || !sourceValid || !paymentSelectionValid))) {return}

    // Freeze the full request across retries, including payment IDs and idempotency key.
    const input: OpeningInput = attempt ?? {
      registerId: register.id,
      selectedPaymentMethodIds: [...selectedPaymentMethodIds],
      details: counts.map(d => ({ ...d })),
      source: actualSource,
      previousSessionId: actualSource === 'PREVIOUS_SESSION' ? last?.id ?? null : null,
      reference: reference.trim() || null,
      notes: notes.trim() || null,
      idempotencyKey: newIdempotencyKey()
    }

    running.current = true
    setBusy(true)
    setAttempt(input)
    setMessage('')
    try {
      const response = await open({ variables: { input } })
      assertCashMutationResult('open', response)
      await control.refresh()
      onDone()
    } catch (error) {
      const failure = describeCashError(error)
      setMessage(failure.message)
      await control.refresh()
      if (failure.knownRejection) {
        setAttempt(null)
      }
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const visibleOwn = control.known && control.session?.status === 'OPEN' &&
    control.session.openedBy === control.access?.actorId
  if (control.session && !busy && !attempt) {
    return <div className={styles.form}>
      <p role='status'>
        {visibleOwn
          ? 'El servidor informa una sesión abierta a tu nombre. Verifica que corresponda a este conteo antes de continuar.'
          : 'Ya existe una sesión operativa. Verifica su estado antes de cobrar.'}
      </p>
      <button type='button' className={styles.secondary} onClick={onDone}>Volver al checkout</button>
    </div>
  }

  return <div className={styles.form} aria-busy={busy}>
    <h3>Apertura · {register.name}</h3>
    <p className={styles.muted}>Base sugerida: {formatCashMinor(register.defaultFloatMinor)}. Cuenta el efectivo real, no copies la base sugerida.</p>
    {previous.loading && <p role='status'>Consultando fondo anterior…</p>}
    {previous.error && <p role='alert'>No se pudo consultar el fondo anterior.</p>}
    <CashDenominationCounter value={counts} onChange={setCounts} disabled={disabled || frozen}/>
    <CashPaymentSetup
      methods={available}
      selectedIds={selectedPaymentMethodIds}
      onSelectedChange={setSelectedPaymentMethodIds}
      disabled={disabled || frozen || catalog.loading || Boolean(catalog.error)}
      canClassify={false}
    />
    {catalog.error && <p role='alert' className={styles.notice}>
      No se pudo consultar el catálogo financiero. Actualiza la caja antes de abrirla.
    </p>}
    <label className={styles.field}>
      Origen del dinero
      <select value={actualSource} disabled={disabled || frozen || requiredPrevious || previous.loading || Boolean(previous.error)} onChange={e => setSource(e.target.value as Source)}>
        <option value='TREASURY'>Tesorería / caja fuerte</option>
        {last && <option value='PREVIOUS_SESSION'>Base retenida del turno anterior</option>}
        <option value='OTHER_DOCUMENTED'>Otro origen documentado</option>
      </select>
    </label>
    {actualSource === 'PREVIOUS_SESSION' && last && <p>Base anterior: {formatCashMinor(last.retainedMinor)}. Si difiere, justifica el conteo.</p>}
    <label className={styles.field}>
      {openingReferenceRequired(actualSource, counted) ? 'Referencia del fondo*' : 'Referencia del fondo (opcional)'}
      <input maxLength={200} value={reference} disabled={disabled || frozen} onChange={e => setReference(e.target.value)} placeholder='Recibo / origen'/>
    </label>
    <label className={styles.field}>
      Observaciones*
      <textarea maxLength={1000} rows={2} value={notes} disabled={disabled || frozen} onChange={e => setNotes(e.target.value)}/>
    </label>
    {!meetsMinimum && <p role='alert'>La base contada es inferior al mínimo configurado.</p>}
    {message && <p className={styles.notice} role='alert'>{message}</p>}
    {attempt && <p className={styles.muted}>Si el resultado es incierto, reintenta los mismos datos o verifica el turno. No registres otra apertura.</p>}
    <div className={styles.actions}>
      <button type='button' className={styles.secondary} disabled={frozen || disabled} onClick={onDone}>Cancelar</button>
      <button
        type='button'
        className={styles.primary}
        disabled={disabled || busy || !control.known || (!attempt && (!ready || !meetsMinimum || !sourceValid || !paymentSelectionValid))}
        onClick={() => void execute()}
      >
        {busy ? 'Verificando…' : attempt ? 'Reintentar apertura' : `Abrir caja · ${formatCashMinor(counted)}`}
      </button>
    </div>
  </div>
}
