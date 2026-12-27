'use client'

import {
 type Expense, type ExpensePayment, useCashReturn,useExpenseMutations, useExpenses, useExpenseSummary 
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, InputHooks, NewSelect, ReportDateRangePicker, type ReportDateRangeValue, StatusTag, Text
} from 'pkg-components'
import {
 useContext, useMemo, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { CASH_ALREADY_RETURNED, CashReturnField } from '../components/CashReturnField'
import { calendarDay, toCalendarDay } from '../receipts/receipt-format'
import styles from '../styles.module.css'
import { ExpenseDialog } from './ExpenseDialog'
import { PayExpenseDialog } from './PayExpenseDialog'

const money = (value: string) => `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
const MODES: Record<string, string> = { CASH: 'Efectivo', BANK: 'Banco', CREDIT: 'A crédito' }
const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const monthStart = (): string => `${today().slice(0, 8)}01`

/** Gastos: resumen por categoría del periodo, lista, registro, pago de los gastos a crédito y anulación. */
export const ExpensesView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [categoryKey, setCategoryKey] = useState('')
  const expenses = useExpenses({ from, to, categoryKey: categoryKey || null })
  const summary = useExpenseSummary(from, to)
  const range = useMemo<ReportDateRangeValue | null>(() => {
    const startDate = calendarDay(from)
    const endDate = calendarDay(to)
    return startDate && endDate ? { startDate, endDate, preset: 'custom' } : null
  }, [from, to])
  const { voidExpense, saving } = useExpenseMutations()
  const [creating, setCreating] = useState(false)
  const [detail, setDetail] = useState<Expense | null>(null)
  const [paying, setPaying] = useState<Expense | null>(null)
  const [reason, setReason] = useState('')
  /** Lo que se va a anular: el gasto o uno de sus pagos. Nada se envía hasta confirmarlo. */
  const [confirming, setConfirming] = useState<{ payment: ExpensePayment | null } | null>(null)
  const payment = confirming?.payment ?? null
  const inCash = confirming !== null && (payment ? payment.method === 'CASH' : detail?.paymentMode === 'CASH')
  const cash = useCashReturn(inCash ? (payment ?? detail)?.sessionId ?? null : null)
  const close = () => { setDetail(null); setConfirming(null); setReason('') }

  const voidIt = async (expense: Expense) => {
    let result: Awaited<ReturnType<typeof voidExpense>> | undefined
    try {
      result = await voidExpense(expense.id, reason.trim(), inCash ? cash.returnSessionId : null, payment?.id ?? null)
    } catch {
      // Repetirlo es seguro: el servidor no anula ni reingresa el efectivo dos veces.
      sendNotification({ title: 'No sabemos si se anuló', description: 'Se perdió la conexión. Vuelve a intentarlo: si ya se había anulado, no se repite.', backgroundColor: 'error' })
      return
    }
    if (payment) {
      sendNotification({ title: result?.success ? 'Pago anulado' : 'No se pudo anular', description: result?.success ? `El gasto vuelve a deber ese valor.${result.cashReturned === false ? ` ${CASH_ALREADY_RETURNED}` : ''}` : (result?.message ?? 'Error inesperado'), backgroundColor: result?.success ? 'success' : 'error' })
      if (result?.success) { setDetail(result.expense); setConfirming(null); setReason('') }
      return
    }
    sendNotification({ title: result?.success ? 'Gasto anulado' : 'No se pudo anular', description: result?.success ? `Se registró el reverso contable.${result.cashReturned === false ? ` ${CASH_ALREADY_RETURNED}` : ''}` : (result?.message ?? 'Error inesperado'), backgroundColor: result?.success ? 'success' : 'error' })
    if (result?.success) {close()}
  }
  const error = expenses.errorMessage ?? summary.errorMessage

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Gastos</Text>
          <Text color='gray-dark'>Servicios, arriendo, honorarios y demás gastos que no son mercancía. Una compra de mercancía no es un gasto.</Text>
        </div>
        {canOperation('registerExpense') && <Button onClick={() => setCreating(true)} primary>Registrar gasto</Button>}
      </header>

      <div className={styles.toolbar}>
        <div className={styles.periodField}>
          <ReportDateRangePicker
            density='compact'
            label=''
            onChange={(next: ReportDateRangeValue) => { setFrom(toCalendarDay(next.startDate)); setTo(toCalendarDay(next.endDate)) }}
            value={range}
          />
        </div>
        <div className={styles.categoryField}>
          <NewSelect
            ariaLabel='Categoría'
            autoSelectDefault={false}
            clearable
            density='compact'
            name='expenses-category'
            onValueChange={value => setCategoryKey(String(value ?? ''))}
            options={(summary.summary?.byCategory ?? []).map(item => ({ id: item.categoryKey, name: item.categoryLabel }))}
            placeholder='Todas las categorías'
            preserveMissingValue
            value={categoryKey || null}
          />
        </div>
      </div>

      {error && <p className={styles.error} role='alert'>{error}</p>}

      <Text as='h2' size='lg' weight='bold'>Gasto del periodo: {money(summary.summary?.total ?? '0')}</Text>
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th>Categoría</th><th>Documentos</th><th>Valor</th></tr></thead>
        <tbody>
          {(summary.summary?.byCategory ?? []).map(row => <tr key={row.categoryKey}><td>{row.categoryLabel}</td><td>{row.count}</td><td>{money(row.amount)}</td></tr>)}
          {!summary.loading && (summary.summary?.byCategory.length ?? 0) === 0 && <tr><td className={styles.empty} colSpan={3}>No hay gastos en el periodo</td></tr>}
        </tbody>
      </table></div>
      <Text color='gray-dark' size='sm'>Incluye el IVA que no se puede descontar. El IVA descontable no es gasto.</Text>

      <Text as='h2' size='lg' weight='bold'>Documentos</Text>
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th>#</th><th>Fecha</th><th>Proveedor</th><th>Documento</th><th>Forma</th><th>Total</th><th>Saldo</th><th>Estado</th></tr></thead>
        <tbody>
          {expenses.items.map(expense => (
            <tr className={styles.clickable} key={expense.id} onClick={() => setDetail(expense)}>
              <td><button type='button' className={styles.link} onClick={event => { event.stopPropagation(); setDetail(expense) }}>#{expense.number}</button></td>
              <td>{expense.accountingDate}</td><td>{expense.supplierName ?? '—'}</td><td>{expense.docLabel ?? 'Sin documento'}</td><td>{MODES[expense.paymentMode]}</td>
              <td>{money(expense.total)}</td><td>{expense.paymentMode === 'CREDIT' && expense.status === 'POSTED' ? money(expense.balance) : '—'}</td>
              <td><StatusTag label={expense.status === 'POSTED' ? 'Registrado' : 'Anulado'} size='sm' tone={expense.status === 'POSTED' ? 'success' : 'failed'} /></td>
            </tr>
          ))}
          {!expenses.loading && expenses.items.length === 0 && <tr><td className={styles.empty} colSpan={8}>No hay gastos</td></tr>}
        </tbody>
      </table></div>

      <ExpenseDialog onClose={() => setCreating(false)} show={creating} />
      {paying && <PayExpenseDialog expense={paying} onClose={() => { setPaying(null); void expenses.refetch() }} />}

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={close} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Gasto #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName ?? 'Sin proveedor'} · {detail.docLabel ?? 'Sin documento'} · {MODES[detail.paymentMode]} · {money(detail.total)}</Text>
            <div className={styles.tableScroll}><table className={styles.table}>
              <thead><tr><th>Categoría</th><th>Descripción</th><th>Valor</th><th>IVA</th><th>Descontable</th></tr></thead>
              <tbody>{detail.lines.map((line, index) => <tr key={`${line.categoryKey}-${index}`}><td>{line.categoryLabel}</td><td>{line.description}</td><td>{money(line.amount)}</td><td>{money(line.tax)}</td><td>{money(line.deductible)}</td></tr>)}</tbody>
            </table></div>
            {detail.payments.length > 0 && <ul>{detail.payments.map(item => <li key={item.id}>Pago #{item.number}: {money(item.amount)} · {item.method === 'BANK' ? 'banco' : 'efectivo'} · {item.accountingDate}
              {detail.status === 'POSTED' && !confirming && canOperation('voidExpense') && <> <Button aria-label={`Anular el pago #${item.number}`} disabled={saving} onClick={() => setConfirming({ payment: item })} type='button'>Anular pago</Button></>}
            </li>)}</ul>}
            {(detail.voidedPayments ?? []).length > 0 && <ul aria-label='Pagos anulados'>{detail.voidedPayments?.map(item => <li key={item.id}>Pago #{item.number}: {money(item.amount)} · {item.method === 'BANK' ? 'banco' : 'efectivo'} · {item.accountingDate} · Anulado{item.voidReason ? `: ${item.voidReason}` : ''}</li>)}</ul>}
            {detail.paymentMode === 'CREDIT' && detail.status === 'POSTED' && <Text>Saldo por pagar: {money(detail.balance)} · vence {detail.dueDate}</Text>}
            {detail.voidReason && <Text color='gray-dark'>Anulado: {detail.voidReason}</Text>}
            {detail.status === 'POSTED' && detail.paymentMode === 'CREDIT' && Number(detail.balance) > 0 && canOperation('payExpense') && (
              <div className={styles.actionsRow}><Button onClick={() => { setPaying(detail); close() }} primary>Pagar</Button></div>
            )}
            {detail.status === 'POSTED' && !confirming && canOperation('voidExpense') && (
              detail.payments.length > 0
                ? <Text color='gray-dark'>Para anular el gasto, anula primero sus pagos.</Text>
                : <div className={styles.actionsRow}><Button disabled={saving} onClick={() => setConfirming({ payment: null })} type='button'>Anular gasto</Button></div>
            )}
            {detail.status === 'POSTED' && confirming && (
              <div aria-label={payment ? `Anular el pago #${payment.number}` : 'Anular el gasto'} role='group'>
                <Text weight='bold'>{payment ? `¿Anular el pago #${payment.number} de ${money(payment.amount)}?` : `¿Anular el gasto #${detail.number}?`}</Text>
                <Text color='gray-dark'>
                  {payment
                    ? 'El gasto vuelve a deber ese valor. Es definitivo: si te equivocas, tendrás que registrar el pago de nuevo.'
                    : 'Es definitivo: el gasto deja de contar y, si te equivocas, tendrás que registrarlo de nuevo.'}
                </Text>
                {inCash && <CashReturnField cash={cash} disabled={saving} />}
                <div className={styles.actionsRow}>
                  <InputHooks disabled={saving} maxLength={300} name='expense-void-reason' onChange={event => setReason(event.target.value)} placeholder='Motivo de la anulación' title='Motivo de la anulación' value={reason} />
                  <Button disabled={saving} onClick={() => setConfirming(null)} type='button'>Volver</Button>
                  <Button disabled={reason.trim().length < 3 || saving || (inCash && !cash.ready)} onClick={() => { void voidIt(detail) }} type='button'>{saving ? 'Anulando…' : 'Sí, anular'}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
