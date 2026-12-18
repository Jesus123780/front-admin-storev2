'use client'

import { getDateFormatter, useSaleCancellationLedger } from 'npm-pkg-hook'
import {
  AlertInfo, Button, InputDate, NewSelect, Section, StatusTag, Table, TableCell, type TableTitleColumn, Text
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
const toDate = (iso: string): Date => new Date(`${iso}T00:00:00`)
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

const COLUMNS: TableTitleColumn[] = [
  { name: 'Venta', width: 'minmax(7rem, 0.8fr)' },
  { name: 'Confirmación', width: 'minmax(11rem, 1fr)' },
  { name: 'Medio', width: 'minmax(5.5rem, 0.6fr)' },
  { name: 'Importe', width: 'minmax(7rem, 0.8fr)', justify: 'flex-end' },
  { name: 'Conciliación', width: 'minmax(14rem, 1.4fr)' },
  { name: 'Observaciones', width: 'minmax(8rem, 1fr)' }
]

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
      <InputDate id='cancellation-ledger-from' label='Desde' date={toDate(from)} value={toDate(from)} maxDate={toDate(to)}
        disabled={!enabled || ledger.loading} onChange={date => { setFrom(getDateFormatter().toLocalYMD(date)) }} />
      <InputDate id='cancellation-ledger-to' label='Hasta' date={toDate(to)} value={toDate(to)} minDate={toDate(from)}
        disabled={!enabled || ledger.loading} onChange={date => { setTo(getDateFormatter().toLocalYMD(date)) }} />
      <Button type='submit' disabled={!enabled || ledger.loading || invalid}>Consultar periodo</Button>
    </form>
    {invalid && <p className={refundStyles.fieldError}>Elige un periodo válido de máximo 31 días.</p>}
    {ledger.error && <AlertInfo type='error' title='No se pudo consultar la conciliación' message={ledger.error.message} />}
    {ledger.summary && <>
      <div className={styles.metrics}>
        <div className={refundStyles.card}>
          <Text size='sm' color='gray-dark'>Conciliado internamente</Text>
          <Text size='2xl' weight={700}>{formatMinor(ledger.summary.confirmedVerifiedMinor)}</Text>
          <Text size='sm' color='gray-dark'>{ledger.summary.confirmedCount} devoluciones</Text>
        </div>
        <div className={refundStyles.card}>
          <Text size='sm' color='gray-dark'>Por revisar (no se cuenta)</Text>
          <Text size='2xl' weight={700}>{formatMinor(ledger.summary.excludedUnverifiedMinor)}</Text>
          <Text size='sm' color='gray-dark'>{ledger.summary.unverifiedCount} devoluciones</Text>
        </div>
      </div>
      <div className={refundStyles.field}>
        <NewSelect id='cancellation-ledger-filter' title='Mostrar' options={[...FILTERS]} value={filter} optionName='label'
          getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false}
          onValueChange={value => { if (value === 'all' || value === 'verified' || value === 'unverified') {setFilter(value)} }} />
      </div>
      <Table
        titles={COLUMNS}
        data={rows}
        loading={ledger.loading}
        enableKeyboardNav
        renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
          <Section key={row.refundId} columnWidth={titles}>
            <TableCell row={rowIndex} col={0}><strong>{row.saleReference}</strong></TableCell>
            <TableCell row={rowIndex} col={1}>{getDateFormatter().formatDateTime(row.confirmedAt, { fallback: '—' })}</TableCell>
            <TableCell row={rowIndex} col={2}>{row.paymentKind}</TableCell>
            <TableCell row={rowIndex} col={3}><span className={styles.amount}>{formatMinor(row.amountMinor)}</span></TableCell>
            <TableCell row={rowIndex} col={4}>
              <div className={styles.verification}>
                <StatusTag label={row.accountingVerified ? 'Conciliada' : 'Por revisar'} tone={row.accountingVerified ? 'success' : 'failed'} size='sm' />
                <Text size='sm' color='gray-dark'>Proveedor: {row.providerVerified ? 'conciliado' : 'sin conciliar'}</Text>
              </div>
            </TableCell>
            <TableCell row={rowIndex} col={5}>
              {row.issues.length > 0
                ? <ul className={styles.issues}>{row.issues.map((issue, index) => <li key={`${issue}-${index}`}>{issueText(issue)}</li>)}</ul>
                : <Text color='gray-dark'>—</Text>}
            </TableCell>
          </Section>
        ))}
      />
      {!ledger.loading && rows.length === 0 && <Text color='gray-dark'>No hay devoluciones para el periodo o filtro elegido.</Text>}
    </>}
  </section>
}
