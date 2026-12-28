import { useReportDirty } from 'npm-pkg-hook'
import {
 AmountInput, Button, CheckboxCube, getCurrencySymbol, InputHooks, NewSelect 
} from 'pkg-components'
import {
 useId, useRef, useState 
} from 'react'

import {
 decimalToMinor, MANUAL_MOVEMENTS, MOVEMENT_NAME, SUPPLIER_PAYMENT_CLASS 
} from './cash-format'
import styles from './cash-management.layout.module.css'
import { advanceOnEnter } from './count-keys'
import { type FieldProblem, focusField } from './form-errors'

type ManualMovement = typeof MANUAL_MOVEMENTS[number]
/** Mismo conjunto que exige permiso de salidas en el servidor. */
const SPENDING: readonly ManualMovement[] = ['MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'TIP_PAYOUT', 'CASH_DROP']
type MovementField = 'amount' | 'notes' | 'reference' | 'supplierClass' | 'deliveryReference' | 'confirmed'

const HELP: Record<ManualMovement, string> = {
  MANUAL_IN: 'Dinero que agregas al cajón y que no viene de una venta.',
  MANUAL_OUT: 'Dinero que sacas del cajón.',
  EXPENSE: 'Compra pequeña pagada con el efectivo del cajón.',
  SUPPLIER_PAYMENT: 'Pago en efectivo a un proveedor. Debes indicar si es un gasto o un anticipo.',
  TIP_PAYOUT: 'Entrega a los trabajadores propinas ya cobradas. Sale de caja y reduce Propinas por pagar (2380); no es un gasto. No puede superar las propinas pendientes de pago. Indica en soporte la planilla o los trabajadores.',
  CASH_DROP: 'Llevas efectivo a la caja fuerte o a tesorería.',
  DELIVERY_PAYOUT: 'Entregas al domiciliario lo que le corresponde de una venta.'
}

export type MovementInput =
  | { kind: 'payout', sessionId: string, saleReference: string, amount: string, reason: string, reference: string, confirmed: boolean }
  | { kind: 'movement', sessionId: string, type: string, amount: string, reason: string, reference: string, accountingConcept?: string }

interface MovementFormProps {
  sessionId: string
  /** Sin el permiso de salidas solo agrega dinero o paga al domiciliario de una venta. */
  canSpend: boolean
  busy: boolean
  onSubmit: (input: MovementInput) => Promise<boolean>
  onCancel: () => void
  onDirty: (dirty: boolean) => void
}

/** Entrada o salida de efectivo del turno. Los importes y permisos los valida el servidor. */
export const MovementForm = ({ sessionId, canSpend, busy, onSubmit, onCancel, onDirty }: MovementFormProps) => {
  const [type, setType] = useState<ManualMovement>('MANUAL_IN')
  const [concept, setConcept] = useState('')
  const [sale, setSale] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState('')
  const [attempted, setAttempted] = useState(false)
  useReportDirty([amount, reason, reference, sale].some(value => value.trim() !== ''), onDirty)

  const minor = decimalToMinor(amount)
  const form = useRef<HTMLFormElement>(null)
  const errorId = useId()
  // En el orden en que se ven los campos: el foco va al primero que falta.
  const problem: FieldProblem<MovementField> | null = minor === null || minor === BigInt(0) ? { field: 'amount', message: 'Escribe el importe.' }
    : type === 'SUPPLIER_PAYMENT' && !concept ? { field: 'supplierClass', message: 'Clasifica el pago a proveedor como gasto o anticipo.' }
    : type === 'DELIVERY_PAYOUT' && !sale.trim() ? { field: 'deliveryReference', message: 'Escribe la referencia de la venta.' }
    : !reason.trim() ? { field: 'notes', message: 'Escribe el motivo.' }
    : type !== 'MANUAL_IN' && !reference.trim() ? { field: 'reference', message: 'Escribe el destino o soporte: quién lo recibió o el número del comprobante.' }
    : type === 'DELIVERY_PAYOUT' && !confirmed ? { field: 'confirmed', message: 'Confirma que entregaste el efectivo.' } : null
  const shown = (field: MovementField) => attempted && problem?.field === field ? problem.message : ''
  const submit = () => {
    if (problem) {setAttempted(true); focusField(form.current, problem.field); return}
    // Al confirmarse, la página cierra este formulario: no quedan datos que se puedan enviar dos veces.
    void onSubmit(type === 'DELIVERY_PAYOUT'
      ? { kind: 'payout', sessionId, saleReference: sale, amount, reason, reference, confirmed }
      : { kind: 'movement', sessionId, type, amount, reason, reference, ...(type === 'SUPPLIER_PAYMENT' ? { accountingConcept: concept } : {}) })
  }
  return (
    <form aria-label='Registrar entrada o salida' className={styles.card} data-panel noValidate ref={form} onSubmit={event => { event.preventDefault(); if (!busy) {submit()} }}>
      <header className={styles.sectionHeader}>
        <h2>Entradas y salidas</h2>
        <p>{HELP[type]}</p>
      </header>
      <div className={styles.formGrid}>
        <NewSelect density='compact'
          title='Tipo de movimiento' name='movementType' value={type} autoSelectDefault={false} clearable={false} disabled={busy}
          options={MANUAL_MOVEMENTS.filter(id => canSpend || !SPENDING.includes(id)).map(id => ({ id, name: MOVEMENT_NAME[id] }))} getOptionValue={option => option.id} getOptionLabel={option => option.name}
          onValueChange={value => { const next = MANUAL_MOVEMENTS.find(id => id === value); if (next) {setType(next); setAttempted(false)} }}
        />
        <div className={styles.amountField}><AmountInput density='compact'
          aria-describedby={shown('amount') ? errorId : undefined} aria-invalid={shown('amount') !== ''} name='amount' label='Importe' aria-label='Importe' value={amount} disabled={busy} prefix={getCurrencySymbol()}
          allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2}
          onValueChange={value => setAmount(value === undefined || value === null ? '' : String(value))}
        />{shown('amount') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('amount')}</p>}</div>
        {type === 'SUPPLIER_PAYMENT' && (
          <NewSelect density='compact'
            title='Clasificación contable' name='supplierClass' error={shown('supplierClass') !== ''} errorMessage={shown('supplierClass') || null} value={concept || null} autoSelectDefault={false} clearable disabled={busy} placeholder='Selecciona…'
            options={Object.entries(SUPPLIER_PAYMENT_CLASS).map(([id, name]) => ({ id, name }))} getOptionValue={option => option.id} getOptionLabel={option => option.name}
            onValueChange={value => setConcept(String(value ?? ''))}
          />
        )}
        {type === 'DELIVERY_PAYOUT' && <InputHooks density='compact' title='Referencia de venta' name='deliveryReference' errorMessage={shown('deliveryReference')} disabled={busy} value={sale} onChange={event => setSale(event.target.value)} />}
        <InputHooks density='compact' title='Motivo' name='notes' errorMessage={shown('notes')} disabled={busy} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
        <InputHooks density='compact' title={type === 'MANUAL_IN' ? 'Origen o soporte (opcional)' : 'Destino o soporte'} name='reference' errorMessage={shown('reference')} disabled={busy} maxLength={200} value={reference} onChange={event => setReference(event.target.value)} />
      </div>
      {type === 'DELIVERY_PAYOUT' && (
        <div aria-describedby={shown('confirmed') ? errorId : undefined} aria-label='Confirmación' className={styles.check} data-field='confirmed' onKeyDown={advanceOnEnter} role='group'><CheckboxCube id='cash-payoutConfirmed' size='sm' checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} label='Confirmo que entregué el efectivo al domiciliario.' />{shown('confirmed') && <p className={styles.fieldError} id={errorId} role='alert'>{shown('confirmed')}</p>}</div>
      )}
      <footer className={styles.formActions}>
        <Button type='button' title='Cancelar' className={styles.secondary} disabled={busy} onClick={onCancel}>Cancelar</Button>
        <Button type='submit' title='Registrar movimiento' primary className={styles.primary} disabled={busy} loading={busy}>Registrar movimiento</Button>
      </footer>
    </form>
  )
}
