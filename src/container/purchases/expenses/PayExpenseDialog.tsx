'use client'

import {
  type Expense, newPurchaseRequestKey, useCashSessions, useExpenseMutations
} from 'npm-pkg-hook'
import {
 AmountInput, AwesomeModal, getCurrencySymbol, InputHooks, NewSelect, Text 
} from 'pkg-components'
import {
  type FormEvent, useContext, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { decimalText } from '../payables/allocation'
import styles from '../styles.module.css'
import { amountText } from './amount-text'
import { PRIOR_REGISTERED } from './messages'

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
    const result = await payExpense(requestKey.current, expense.id, { amount: decimalText(amount), method, sessionId: method === 'CASH' ? sessionId : null, reference: reference || null }).catch(() => null)
    sendNotification({
      title: result?.success ? 'Pago registrado' : 'No se pudo pagar',
      description: result?.success ? `Saldo pendiente ${result.expense?.balance ?? ''}` : (result?.code === 'EXPENSE_IDEMPOTENCY_CONFLICT' ? PRIOR_REGISTERED : result?.message ?? 'No se pudo confirmar. Reintenta sin cambiar los datos: si ya quedó registrado, no se duplica.'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
  }

  return (
    <AwesomeModal
      borderRadius='12px' btnCancel btnConfirm cancel='Cancelar' confirm='Registrar pago' customHeight='auto' header hideOnConfirm={false} padding={0}
      confirmDisabled={!(Number(decimalText(amount)) > 0) || (method === 'CASH' && !sessionId)}
      disabled={saving}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose} preventClose={saving} show size={styles.dialog} title={`Pagar el gasto #${expense.number}`}
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <Text>{expense.supplierName} · saldo {expense.balance}</Text>
        <div className={styles.grid}>
          <NewSelect
            autoSelectDefault={false}
            floatingList
            preserveMissingValue
            density='compact'
            name='expense-pay-method'
            onValueChange={value => setMethod(value as 'BANK' | 'CASH')}
            options={[{ id: 'BANK', name: 'Transferencia / banco' }, { id: 'CASH', name: 'Efectivo de la caja' }]}
            required
            title='Medio'
            value={method}
          />
          {method === 'CASH' && (
            <NewSelect
              autoSelectDefault={false}
              floatingList
              preserveMissingValue
              density='compact'
              name='expense-pay-session'
              onValueChange={value => setSessionId(String(value ?? ''))}
              options={open.map(session => ({ id: session.id, name: `${session.businessDate} · ${session.id.slice(0, 8)}` }))}
              required
              title='Caja abierta'
              value={sessionId || null}
            />
          )}
          <AmountInput
            allowDecimals
            allowNegativeValue={false}
            decimalsLimit={2}
            density='compact'
            label='Valor*'
            name='expense-pay-amount'
            onValueChange={(value: string | number | undefined) => setAmount(amountText(value))}
            prefix={getCurrencySymbol()}
            value={amount}
          />
          <InputHooks density='compact' maxLength={200} name='expense-pay-reference' onChange={event => setReference(event.target.value)} title='Referencia / soporte' value={reference} />
        </div>
        <Text color='gray-dark' size='sm'>El pago no puede superar el saldo. En efectivo, el dinero sale de la caja seleccionada (debe ser tuya y estar abierta).</Text>
      </form>
    </AwesomeModal>
  )
}
