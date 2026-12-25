import type { CashSession, Denomination } from 'npm-pkg-hook'
import {
 Button, CashDenominationCounter, CheckboxCube, countCashMinor, emptyCashCount, formatCashMinor, InputHooks 
} from 'pkg-components'
import {
 useId, useRef, useState 
} from 'react'

import styles from './cash-management.layout.module.css'
import { advanceOnEnter } from './count-keys'
import { type FieldProblem, focusField } from './form-errors'
import { useReportDirty } from './useReportDirty'

export type CountMode = 'INTERMEDIATE' | 'CLOSING' | 'RECOUNT'
export interface CountInput { details: Denomination[], notes: string, confirmedZero: boolean }

const TEXT: Record<CountMode, { title: string, effect: string, submit: string }> = {
  INTERMEDIATE: { title: 'Arqueo intermedio', effect: 'Queda guardado en el historial. No cierra la caja ni cambia ventas.', submit: 'Guardar arqueo' },
  CLOSING: { title: 'Arqueo de cierre', effect: 'Al confirmar se compara con lo esperado. Si la diferencia supera la tolerancia, alguien debe aprobarla.', submit: 'Confirmar conteo' },
  RECOUNT: { title: 'Volver a contar', effect: 'El conteo anterior se conserva en el historial. No se ajustan ventas ni movimientos.', submit: 'Confirmar reconteo' }
}

interface CountFormProps {
  mode: CountMode
  session: Pick<CashSession, 'blindCountRequired'>
  busy: boolean
  onSubmit: (input: CountInput) => Promise<boolean>
  onCancel?: () => void
  onDirty: (dirty: boolean) => void
}

/** Conteo físico por denominación. En arqueo ciego no menciona ni insinúa el saldo esperado. */
export const CountForm = ({ mode, session, busy, onSubmit, onCancel, onDirty }: CountFormProps) => {
  const [details, setDetails] = useState(emptyCashCount)
  const [notes, setNotes] = useState('')
  const [confirmedZero, setConfirmedZero] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const total = String(countCashMinor(details))
  const empty = total === '0'
  useReportDirty(!empty || notes.trim() !== '', onDirty)
  const text = TEXT[mode]
  const form = useRef<HTMLFormElement>(null)
  const errorId = useId()
  const problem: FieldProblem<'count' | 'notes'> | null = empty && !confirmedZero ? { field: 'count', message: 'Escribe las cantidades o confirma que no hay efectivo.' }
    : mode === 'RECOUNT' && !notes.trim() ? { field: 'notes', message: 'Escribe por qué vuelves a contar.' } : null
  const shown = (field: 'count' | 'notes') => attempted && problem?.field === field ? problem.message : ''
  const submit = () => {
    if (problem) {setAttempted(true); focusField(form.current, problem.field); return}
    void onSubmit({ details, notes, confirmedZero })
  }
  return (
    <form aria-label={text.title} className={styles.card} data-panel noValidate ref={form} onSubmit={event => { event.preventDefault(); if (!busy) {submit()} }}>
      <header className={styles.sectionHeader}>
        <h2>{text.title}</h2>
        <p>{session.blindCountRequired && mode !== 'RECOUNT' ? 'Conteo ciego: cuenta solo lo que hay en el cajón. ' : 'Cuenta solo billetes y monedas; no incluyas pagos electrónicos. '}{text.effect}</p>
      </header>
      <div aria-describedby={shown('count') ? errorId : undefined} aria-label='Conteo' className={styles.denominations} data-field='count' onKeyDown={advanceOnEnter} role='group'>
        <CashDenominationCounter value={details} disabled={busy} onChange={next => { setDetails(next); setConfirmedZero(false) }} />
      </div>
      {shown('count') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('count')}</p>}
      {empty && (
        <div className={styles.check} onKeyDown={advanceOnEnter}><CheckboxCube id='cash-zeroConfirmed' size='sm' checked={confirmedZero} disabled={busy} onChange={event => setConfirmedZero(event.target.checked)} label='Conté la caja y no hay efectivo.' /></div>
      )}
      <InputHooks density='compact' title={mode === 'RECOUNT' ? 'Motivo del reconteo' : 'Observaciones (opcionales)'} name='notes' as='textarea' type='textarea' rows={2} maxLength={1000} disabled={busy} errorMessage={shown('notes')} value={notes} onChange={event => setNotes(event.target.value)} />
      <footer className={styles.formActions}>
        {onCancel && <Button type='button' title='Cancelar' className={styles.secondary} disabled={busy} onClick={onCancel}>Cancelar</Button>}
        <Button type='submit' title={text.submit} primary className={styles.primary} disabled={busy} loading={busy}>{text.submit}{empty ? '' : ` · ${formatCashMinor(total)}`}</Button>
      </footer>
    </form>
  )
}
