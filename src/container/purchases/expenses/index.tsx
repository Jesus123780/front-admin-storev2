'use client'

import {
  type Expense, useExpenseMutations, useExpenses, useExpenseSummary
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, StatusTag, Text
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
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
  const { voidExpense, saving } = useExpenseMutations()
  const [creating, setCreating] = useState(false)
  const [detail, setDetail] = useState<Expense | null>(null)
  const [paying, setPaying] = useState<Expense | null>(null)
  const [reason, setReason] = useState('')

  const voidIt = async (expense: Expense) => {
    const result = await voidExpense(expense.id, reason)
    sendNotification({ title: result?.success ? 'Gasto anulado' : 'No se pudo anular', description: result?.success ? 'Se registró el reverso contable' : (result?.message ?? 'Error inesperado'), backgroundColor: result?.success ? 'success' : 'error' })
    if (result?.success) { setDetail(null); setReason('') }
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
        <label className={styles.field}><span>Desde</span><input max={to} onChange={event => setFrom(event.target.value)} type='date' value={from} /></label>
        <label className={styles.field}><span>Hasta</span><input min={from} onChange={event => setTo(event.target.value)} type='date' value={to} /></label>
        <label className={styles.field}>
          <span>Categoría</span>
          <select onChange={event => setCategoryKey(event.target.value)} value={categoryKey}>
            <option value=''>Todas</option>
            {(summary.summary?.byCategory ?? []).map(row => <option key={row.categoryKey} value={row.categoryKey}>{row.categoryLabel}</option>)}
          </select>
        </label>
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

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={() => setDetail(null)} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Gasto #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName ?? 'Sin proveedor'} · {detail.docLabel ?? 'Sin documento'} · {MODES[detail.paymentMode]} · {money(detail.total)}</Text>
            <div className={styles.tableScroll}><table className={styles.table}>
              <thead><tr><th>Categoría</th><th>Descripción</th><th>Valor</th><th>IVA</th><th>Descontable</th></tr></thead>
              <tbody>{detail.lines.map((line, index) => <tr key={`${line.categoryKey}-${index}`}><td>{line.categoryLabel}</td><td>{line.description}</td><td>{money(line.amount)}</td><td>{money(line.tax)}</td><td>{money(line.deductible)}</td></tr>)}</tbody>
            </table></div>
            {detail.payments.length > 0 && <ul>{detail.payments.map(payment => <li key={payment.id}>Pago #{payment.number}: {money(payment.amount)} · {payment.method === 'BANK' ? 'banco' : 'efectivo'} · {payment.accountingDate}</li>)}</ul>}
            {detail.paymentMode === 'CREDIT' && detail.status === 'POSTED' && <Text>Saldo por pagar: {money(detail.balance)} · vence {detail.dueDate}</Text>}
            {detail.voidReason && <Text color='gray-dark'>Anulado: {detail.voidReason}</Text>}
            {detail.status === 'POSTED' && detail.paymentMode === 'CREDIT' && Number(detail.balance) > 0 && canOperation('payExpense') && (
              <div className={styles.actionsRow}><Button onClick={() => { setPaying(detail); setDetail(null) }} primary>Pagar</Button></div>
            )}
            {detail.status === 'POSTED' && detail.paymentMode === 'CASH' && <Text color='gray-dark'>Un gasto en efectivo se corrige con el reverso del movimiento de la caja.</Text>}
            {detail.status === 'POSTED' && detail.paymentMode !== 'CASH' && canOperation('voidExpense') && (
              <div className={styles.actionsRow}>
                <input aria-label='Motivo de la anulación' className={styles.reason} maxLength={300} onChange={event => setReason(event.target.value)} placeholder='Motivo de la anulación' value={reason} />
                <Button disabled={reason.trim().length < 3 || saving} onClick={() => { void voidIt(detail) }}>Anular gasto</Button>
              </div>
            )}
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
