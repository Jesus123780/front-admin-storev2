'use client'

import {
  type Expense, newPurchaseRequestKey, useCashSessions, useExpenseMutations
} from 'npm-pkg-hook'
import { AwesomeModal, Text } from 'pkg-components'
import {
  type FormEvent, useContext, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

/** Pago (total o parcial) de un gasto a crédito, por banco o desde una caja abierta. */
export const PayExpenseDialog = ({ expense, onClose }: { expense: Expense, onClose: () => void }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const requestKey = useRef(newPurchaseRequestKey())
  const sessions = useCashSessions(true)
  const { payExpense, saving } = useExpenseMutations()
  const [method, setMethod] = useState<'BANK' | 'CASH'>('BANK')
  const [sessionId, setSessionId] = useState('')
  const [amount, setAmount] = useState(expense.balance)
  const [reference, setReference] = useState('')
  const open = (sessions.data?.getCashSessions ?? []).filter(session => session.status === 'OPEN')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) {return}
    const result = await payExpense(requestKey.current, expense.id, { amount, method, sessionId: method === 'CASH' ? sessionId : null, reference: reference || null })
    sendNotification({
      title: result?.success ? 'Pago registrado' : 'No se pudo pagar',
      description: result?.success ? `Saldo pendiente ${result.expense?.balance ?? ''}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
    else {requestKey.current = result?.code === 'EXPENSE_IDEMPOTENCY_CONFLICT' ? newPurchaseRequestKey() : requestKey.current}
  }

  return (
    <AwesomeModal
      borderRadius='12px' btnCancel btnConfirm cancel='Cancelar' confirm='Registrar pago' customHeight='auto' header hideOnConfirm={false} padding={0}
      confirmDisabled={!amount || (method === 'CASH' && !sessionId)}
      disabled={saving}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose} preventClose={saving} show size={styles.dialog} title={`Pagar el gasto #${expense.number}`}
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <Text>{expense.supplierName} · saldo {expense.balance}</Text>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Medio*</span>
            <select onChange={event => setMethod(event.target.value as 'BANK' | 'CASH')} value={method}>
              <option value='BANK'>Transferencia / banco</option>
              <option value='CASH'>Efectivo de la caja</option>
            </select>
          </label>
          {method === 'CASH' && (
            <label className={styles.field}>
              <span>Caja abierta*</span>
              <select onChange={event => setSessionId(event.target.value)} required value={sessionId}>
                <option value=''>Selecciona…</option>
                {open.map(session => <option key={session.id} value={session.id}>{session.businessDate} · {session.id.slice(0, 8)}</option>)}
              </select>
            </label>
          )}
          <label className={styles.field}><span>Valor*</span><input inputMode='decimal' onChange={event => setAmount(event.target.value.replace(',', '.'))} required value={amount} /></label>
          <label className={styles.field}><span>Referencia / soporte</span><input maxLength={200} onChange={event => setReference(event.target.value)} value={reference} /></label>
        </div>
        <Text color='gray-dark' size='sm'>El pago no puede superar el saldo. En efectivo, el dinero sale de la caja seleccionada (debe ser tuya y estar abierta).</Text>
      </form>
    </AwesomeModal>
  )
}
