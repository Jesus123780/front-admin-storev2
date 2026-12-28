import type {
 CashContext, CashRegister, CashSession 
} from 'npm-pkg-hook'
import { useReportDirty } from 'npm-pkg-hook'
import {
 AmountInput, AwesomeModal, Button, CashVarianceSummary, CheckboxCube, formatCashMinor, getCurrencySymbol, InputHooks 
} from 'pkg-components'
import {
 useId, useRef, useState 
} from 'react'

import { closingTransfer, suggestedRetained } from './cash-format'
import { canApproveSession, closesSession } from './cash-guide'
import styles from './cash-management.layout.module.css'
import { type FieldProblem, focusField } from './form-errors'

export interface FinalizeInput { retained: string, destination: string, reason: string, confirmedTransfer: boolean }

interface ClosePanelProps {
  session: CashSession
  register: CashRegister
  access: CashContext
  busy: boolean
  onRecount: () => void
  onApprove: (input: { reason: string, confirmSelfApproval: boolean }) => Promise<boolean>
  onFinalize: (input: FinalizeInput) => Promise<boolean>
  onDirty: (dirty: boolean) => void
}

type StepProps = Omit<ClosePanelProps, 'onRecount' | 'access' | 'register'>

const ApprovalForm = ({ session, access, busy, onApprove, onDirty }: Pick<ClosePanelProps, 'session' | 'access' | 'busy' | 'onApprove' | 'onDirty'>) => {
  const [reason, setReason] = useState('')
  const [selfConfirmed, setSelfConfirmed] = useState(false)
  useReportDirty(reason.trim() !== '', onDirty)
  const own = session.openedBy === access.actorId
  // El dueño está exento de la segunda persona; en modo de operador único se confirma aparte.
  const needsConfirmation = own && !access.isSuperAdmin
  const root = useRef<HTMLDivElement>(null)
  const errorId = useId()
  const [attempted, setAttempted] = useState(false)
  const problem: FieldProblem<'notes' | 'selfConfirmed'> | null = !reason.trim() ? { field: 'notes', message: 'Escribe por qué aceptas la diferencia.' }
    : needsConfirmation && !selfConfirmed ? { field: 'selfConfirmed', message: 'Confirma que apruebas tu propio arqueo.' } : null
  const shown = (field: 'notes' | 'selfConfirmed') => attempted && problem?.field === field ? problem.message : ''
  const approve = () => {
    if (problem) {setAttempted(true); focusField(root.current, problem.field); return}
    void onApprove({ reason, confirmSelfApproval: own && selfConfirmed })
  }
  return (
    <div className={styles.stage} ref={root}>
      <p>{own && access.isSuperAdmin ? 'Como dueño puedes aprobar tu propio arqueo: justifica la diferencia.' : own ? 'Modo local de operador único: aprueba únicamente una diferencia real y documentada.' : 'Al aprobar dejas constancia de que revisaste la diferencia. No cambia ventas ni movimientos.'}</p>
      <InputHooks density='compact' title='Justificación' errorMessage={shown('notes')} name='notes' as='textarea' type='textarea' rows={2} maxLength={1000} disabled={busy} value={reason} onChange={event => setReason(event.target.value)} />
      {needsConfirmation && <div aria-describedby={shown('selfConfirmed') ? errorId : undefined} aria-label='Confirmación' className={styles.check} data-field='selfConfirmed' role='group'><CheckboxCube id='cash-selfConfirmed' size='sm' checked={selfConfirmed} disabled={busy} onChange={event => setSelfConfirmed(event.target.checked)} label='Confirmo que apruebo mi propio arqueo en modo local de operador único.' />{shown('selfConfirmed') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('selfConfirmed')}</p>}</div>}
      <footer className={styles.formActions}>
        <Button type='button' title='Aprobar diferencia' primary className={styles.primary} loading={busy} disabled={busy} onClick={approve}>Aprobar diferencia</Button>
      </footer>
    </div>
  )
}

type FinalizeField = 'retain' | 'destination' | 'notes' | 'transferConfirmed'

const FinalizeForm = ({ session, register, busy, onFinalize, onDirty }: Omit<StepProps, 'onApprove'> & Pick<ClosePanelProps, 'register'>) => {
  const [initial] = useState(() => suggestedRetained(session.countAtCloseMinor ?? '0', register.defaultFloatMinor, session.roundingUnitMinor))
  const [retained, setRetained] = useState(initial)
  const [destination, setDestination] = useState('')
  const [reason, setReason] = useState('')
  const [confirmedTransfer, setConfirmedTransfer] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [attempted, setAttempted] = useState(false)
  useReportDirty(destination.trim() !== '' || reason.trim() !== '', onDirty)
  const transfer = closingTransfer(retained, session)
  const moves = transfer !== null && transfer !== '0'
  // Misma regla del servidor: solo la justificación de quien aprobó exime de escribir otra. Las notas de apertura no.
  const needsReason = session.varianceMinor !== '0' && !(session.approvedBy && session.reason)
  const root = useRef<HTMLDivElement>(null)
  const errorId = useId()
  const problem: FieldProblem<FinalizeField> | null = transfer === null ? { field: 'retain', message: `Revisa la base: debe ser un importe en monedas válidas y no superar lo contado (${formatCashMinor(session.countAtCloseMinor)}).` }
    : moves && !destination.trim() ? { field: 'destination', message: 'Indica a dónde llevas el excedente.' }
    : needsReason && !reason.trim() ? { field: 'notes', message: 'Justifica la diferencia antes de cerrar.' }
    : moves && !confirmedTransfer ? { field: 'transferConfirmed', message: 'Confirma que trasladaste el excedente.' } : null
  const shown = (field: FinalizeField) => attempted && problem?.field === field ? problem.message : ''
  const review = () => {
    if (problem) {setAttempted(true); focusField(root.current, problem.field); return}
    setConfirming(true)
  }
  return (
    <div className={styles.stage} ref={root}>
      <div className={styles.formGrid}>
        <div className={styles.amountField}><AmountInput density='compact'
          aria-describedby={shown('retain') ? errorId : undefined} aria-invalid={shown('retain') !== ''} name='retain' label='Base que se queda' aria-label='Base que se queda' value={retained} disabled={busy} prefix={getCurrencySymbol()}
          allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2}
          onValueChange={value => { setRetained(value === undefined || value === null ? '' : String(value)); setConfirmedTransfer(false) }}
        />{shown('retain') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('retain')}</p>}</div>
        <dl className={styles.transfer}><dt>Excedente que sacas</dt><dd>{transfer === null ? '—' : formatCashMinor(transfer)}</dd></dl>
        {moves && <InputHooks density='compact' title='Destino del excedente' name='destination' errorMessage={shown('destination')} maxLength={200} disabled={busy} value={destination} onChange={event => setDestination(event.target.value)} />}
        <InputHooks density='compact' title={needsReason ? 'Justificación de la diferencia' : 'Observaciones (opcionales)'} name='notes' errorMessage={shown('notes')} maxLength={1000} disabled={busy} value={reason} onChange={event => setReason(event.target.value)} />
      </div>
      {moves && <div aria-describedby={shown('transferConfirmed') ? errorId : undefined} aria-label='Confirmación' className={styles.check} data-field='transferConfirmed' role='group'><CheckboxCube id='cash-transferConfirmed' size='sm' checked={confirmedTransfer} disabled={busy} onChange={event => setConfirmedTransfer(event.target.checked)} label='Ya saqué el excedente del cajón.' />{shown('transferConfirmed') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('transferConfirmed')}</p>}</div>}
      <footer className={styles.formActions}>
        <Button type='button' title='Cerrar turno' primary className={styles.primary} disabled={busy} onClick={review}>Cerrar turno</Button>
      </footer>
      {confirming && transfer !== null && (
        <AwesomeModal
          show size={styles.confirm} customHeight='auto' borderRadius='14px' padding={20}
          title='Cerrar el turno' confirm={busy ? 'Cerrando…' : 'Cerrar definitivamente'} cancel='Volver'
          disabled={busy} preventClose={busy} hideOnConfirm={false}
          onConfirm={() => { void onFinalize({ retained, destination, reason, confirmedTransfer }).then(() => setConfirming(false)) }} onHide={() => setConfirming(false)}
        >
          <dl className={styles.review}>
            <div><dt>Contado</dt><dd>{formatCashMinor(session.countAtCloseMinor)}</dd></div>
            <div><dt>Diferencia</dt><dd>{formatCashMinor(session.varianceMinor)}</dd></div>
            <div><dt>Se queda en caja</dt><dd>{formatCashMinor((BigInt(session.countAtCloseMinor ?? '0') - BigInt(transfer)).toString())}</dd></div>
            <div><dt>Excedente</dt><dd>{formatCashMinor(transfer)}{moves && <small>{destination}</small>}</dd></div>
          </dl>
          <p>El cierre es definitivo y no se puede editar.</p>
        </AwesomeModal>
      )}
    </div>
  )
}

/** Resultado del conteo de cierre: diferencia, aprobación si hace falta y cierre definitivo. */
export const ClosePanel = ({ session, register, access, busy, onRecount, onApprove, onFinalize, onDirty }: ClosePanelProps) => {
  const closes = closesSession({ access, session })
  const canRecount = closes && access.canClose && !session.approvedBy
  return (
    <section aria-label='Verificación y cierre' className={styles.card} data-panel>
      <header className={styles.sectionHeader}>
        <h2>Resultado del conteo</h2>
        {canRecount && <Button type='button' title='Volver a contar' className={styles.secondary} disabled={busy} onClick={onRecount}>Volver a contar</Button>}
      </header>
      <CashVarianceSummary expected={session.expectedAtCountMinor} counted={session.countAtCloseMinor} variance={session.varianceMinor} />
      {session.status === 'PENDING_APPROVAL'
        ? canApproveSession({ access, session }) && <ApprovalForm access={access} busy={busy} onApprove={onApprove} onDirty={onDirty} session={session} />
        : closes && access.canClose && <FinalizeForm key={session.closingCountId} busy={busy} onDirty={onDirty} onFinalize={onFinalize} register={register} session={session} />}
    </section>
  )
}
