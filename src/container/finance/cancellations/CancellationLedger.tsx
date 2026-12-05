'use client'

import { getDateFormatter, useSaleCancellationLedger } from 'npm-pkg-hook'
import {
 AlertInfo, NewSelect, StatusTag 
} from 'pkg-components'
import {
 type FormEvent, useContext, useMemo, useState 
} from 'react'

import { Context } from '../../../context/Context'
import { formatMinor } from '../refunds/refundMoney'
import refundStyles from '../refunds/Refunds.module.css'
import { issueText } from './cancellationFlow'
import styles from './CancellationsPage.module.css'

const today = (): string => getDateFormatter().toLocalYMD(new Date())
function shiftDate (iso: string, days: number): string {
  const value = new Date(`${iso}T00:00:00.000Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
/** Periodo inclusivo válido de máximo 31 días. */
export function validRange (from: string, to: string): boolean {
  const a = Date.parse(`${from}T00:00:00.000Z`)
  const b = Date.parse(`${to}T00:00:00.000Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) &&
    Number.isFinite(a) && Number.isFinite(b) &&
    new Date(a).toISOString().slice(0, 10) === from && new Date(b).toISOString().slice(0, 10) === to &&
    b >= a && (b - a) / 86_400_000 < 31
}

const FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'verified', label: 'Conciliados' },
  { value: 'unverified', label: 'Por revisar' }
] as const
type Filter = typeof FILTERS[number]['value']

/** Conciliación de las devoluciones confirmadas que pertenecen a cancelaciones, por periodo. */
export function CancellationLedger ({ enabled }: { enabled: boolean }) {
  const { sendNotification } = useContext(Context)
  const [from, setFrom] = useState(() => shiftDate(today(), -6))
  const [to, setTo] = useState(today)
  const [range, setRange] = useState(() => ({ from: shiftDate(today(), -6), to: today() }))
  const [filter, setFilter] = useState<Filter>('all')
  const ledger = useSaleCancellationLedger(range.from, range.to, { enabled, sendNotification })
  const rows = useMemo(() => ledger.rows.filter(row =>
    filter === 'all' || (filter === 'verified' ? row.accountingVerified : !row.accountingVerified)), [ledger.rows, filter])
  const invalid = !validRange(from, to)

  function submit (event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (invalid) {return}
    if (range.from === from && range.to === to) {void ledger.refetch().catch(() => undefined)} else {setRange({ from, to })}
  }

  return <section className={refundStyles.panel} aria-labelledby='cancellation-ledger-heading' aria-busy={ledger.loading}>
    <div className={refundStyles.sectionHeader}>
      <h2 id='cancellation-ledger-heading' className={refundStyles.cardTitle}>Conciliación de cancelaciones</h2>
    </div>
    <p className={refundStyles.help}>Solo devoluciones confirmadas que pertenecen a cancelaciones. Periodos de hasta 31 días.</p>
    <form className={styles.rangeForm} onSubmit={submit}>
      <label className={styles.dateField}><span>Desde</span><input type='date' value={from} required onChange={event => { setFrom(event.target.value) }} /></label>
      <label className={styles.dateField}><span>Hasta</span><input type='date' value={to} required onChange={event => { setTo(event.target.value) }} /></label>
      <button type='submit' className={refundStyles.secondary} disabled={!enabled || ledger.loading || invalid}>Consultar periodo</button>
    </form>
    {invalid && <p className={refundStyles.fieldError}>Elige un periodo válido de máximo 31 días.</p>}
    {ledger.error && <AlertInfo type='error' title='No se pudo consultar la conciliación' message={ledger.error.message} />}
    {ledger.summary && <>
      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.muted}>Conciliado internamente</span>
          <strong>{formatMinor(ledger.summary.confirmedVerifiedMinor)}</strong>
          <span className={styles.muted}>{ledger.summary.confirmedCount} devoluciones</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.muted}>Por revisar (no se cuenta)</span>
          <strong>{formatMinor(ledger.summary.excludedUnverifiedMinor)}</strong>
          <span className={styles.muted}>{ledger.summary.unverifiedCount} devoluciones</span>
        </div>
      </div>
      <div className={refundStyles.field}>
        <NewSelect id='cancellation-ledger-filter' title='Mostrar' options={[...FILTERS]} value={filter} optionName='label'
          getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false}
          onValueChange={value => { if (value === 'all' || value === 'verified' || value === 'unverified') {setFilter(value)} }} />
      </div>
      <div className={styles.tableViewport}>
        <table className={styles.table}>
          <thead><tr><th scope='col'>Venta</th><th scope='col'>Confirmación</th><th scope='col'>Medio</th>
            <th scope='col'>Importe</th><th scope='col'>Conciliación</th><th scope='col'>Observaciones</th></tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.refundId}>
              <td><strong>{row.saleReference}</strong></td>
              <td>{getDateFormatter().formatDateTime(row.confirmedAt, { fallback: '—' })}</td>
              <td>{row.paymentKind}</td>
              <td className={styles.amount}>{formatMinor(row.amountMinor)}</td>
              <td>
                <StatusTag label={row.accountingVerified ? 'Conciliada' : 'Por revisar'} tone={row.accountingVerified ? 'success' : 'failed'} size='sm' />
                <span className={styles.muted}>Proveedor: {row.providerVerified ? 'conciliado' : 'sin conciliar'}</span>
              </td>
              <td>{row.issues.length > 0 ? <ul className={styles.issues}>{row.issues.map((issue, index) => <li key={`${issue}-${index}`}>{issueText(issue)}</li>)}</ul> : '—'}</td>
            </tr>)}
            {rows.length === 0 && <tr><td colSpan={6} className={styles.tableEmpty}>No hay devoluciones para el periodo o filtro elegido.</td></tr>}
          </tbody>
        </table>
      </div>
    </>}
  </section>
}
