'use client'

import { getDateFormatter, useSaleCancellationLedger } from 'npm-pkg-hook'
import {
  AlertInfo, Button, ContextualEmptyState, FinancialMetricCard, Icon, ReportDateRangePicker, type ReportDateRangeValue,
  Section, StatusTag, Stepper, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import {
  type FormEvent, useContext, useMemo, useState, useSyncExternalStore
} from 'react'

import { Context } from '../../../context/Context'
import { formatMinor } from '../refunds/refundMoney'
import refundStyles from '../refunds/Refunds.module.css'
import { issueText, PAYMENT_LABELS } from './cancellationFlow'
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

type Filter = 'all' | 'verified' | 'unverified'
const FILTERS: ReadonlyArray<{ value: Filter, label: string }> = [
  { value: 'all', label: 'Todos' }, { value: 'verified', label: 'Conciliados' }, { value: 'unverified', label: 'Por revisar' }
]

const COLUMNS: TableTitleColumn[] = [
  { name: 'Venta', width: 'minmax(7rem, 0.8fr)' },
  { name: 'Confirmación', width: 'minmax(12rem, 1fr)' },
  { name: 'Medio', width: 'minmax(8rem, 0.8fr)' },
  { name: 'Interna', width: 'minmax(8rem, 0.7fr)' },
  { name: 'Proveedor', width: 'minmax(8rem, 0.8fr)' },
  { name: 'Observaciones', width: 'minmax(9rem, 1.2fr)' },
  { name: 'Importe', width: 'minmax(8rem, 0.8fr)', justify: 'flex-end' }
]

const PAYMENT_ICONS: Readonly<Record<string, string>> = {
  CASH: 'IconBanknote', CARD: 'IconCreditCard', BANK_TRANSFER: 'IconTransfer', DIGITAL_WALLET: 'IconWallet'
}

const NARROW = '(max-width: 640px)'
const subscribeNarrow = (notify: () => void) => {
  const query = window.matchMedia?.(NARROW)
  query?.addEventListener('change', notify)
  return () => { query?.removeEventListener('change', notify) }
}
/** En teléfono las filas se presentan como tarjetas; la tabla necesita más de 60rem. */
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia?.(NARROW).matches ?? false, () => false)

const refundCount = (count: number) => `${count} ${count === 1 ? 'devolución' : 'devoluciones'}`

type Row = ReturnType<typeof useSaleCancellationLedger>['rows'][number]

const Method = ({ kind }: { kind: string }) => <span className={styles.method}>
  <Icon color='currentColor' icon={PAYMENT_ICONS[kind] ?? 'IconDollar'} size={16} />
  {PAYMENT_LABELS[kind] ?? 'Otro medio'}
</span>

const Internal = ({ row }: { row: Row }) =>
  <StatusTag label={row.accountingVerified ? 'Conciliada' : 'Por revisar'} tone={row.accountingVerified ? 'success' : 'review'} size='sm' />

/** El efectivo no pasa por un proveedor de pagos: no hay nada que conciliar con él. */
const providerText = (row: Row): string => {
  if (row.paymentKind === 'CASH') {return 'No aplica'}
  return row.providerVerified ? 'Conciliada' : 'Sin verificar'
}

const Issues = ({ row }: { row: Row }) => row.issues.length > 0
  ? <ul className={styles.issues}>{row.issues.map((issue, index) => <li key={`${issue}-${index}`}>{issueText(issue)}</li>)}</ul>
  : <Text color='gray-dark'>—</Text>

const confirmedAt = (row: Row) => getDateFormatter().formatDateTime(row.confirmedAt, { fallback: '—' })

/** Conciliación de las devoluciones confirmadas que pertenecen a cancelaciones, por periodo. */
export function CancellationLedger ({ enabled }: { enabled: boolean }) {
  const { sendNotification } = useContext(Context)
  const [period, setPeriod] = useState<ReportDateRangeValue>(() =>
    ({ startDate: toDate(shiftDate(today(), -6)), endDate: toDate(today()), preset: 'custom' }))
  const [range, setRange] = useState(() => ({ from: shiftDate(today(), -6), to: today() }))
  const [filter, setFilter] = useState<Filter>('all')
  const narrow = useNarrow()
  const ledger = useSaleCancellationLedger(range.from, range.to, { enabled, sendNotification })
  const rows = useMemo(() => ledger.rows.filter(row =>
    filter === 'all' || (filter === 'verified' ? row.accountingVerified : !row.accountingVerified)), [ledger.rows, filter])
  const from = getDateFormatter().toLocalYMD(period.startDate)
  const to = getDateFormatter().toLocalYMD(period.endDate)
  const invalid = !validRange(from, to)
  const { summary, loading } = ledger
  const pending = summary?.unverifiedCount ?? 0
  const counts: Record<Filter, number> | null = summary === null
    ? null
    : { all: summary.confirmedCount + summary.unverifiedCount, verified: summary.confirmedCount, unverified: summary.unverifiedCount }

  function submit (event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (invalid) {return}
    if (range.from === from && range.to === to) {void ledger.refetch().catch(() => undefined)} else {setRange({ from, to })}
  }

  return <section className={`${refundStyles.panel} ${styles.ledger}`} aria-labelledby='cancellation-ledger-heading' aria-busy={loading}>
    <header className={styles.ledgerHeader}>
      <span className={styles.ledgerIcon} aria-hidden='true'><Icon color='currentColor' icon='IconDollar' size={20} /></span>
      <div>
        <h2 id='cancellation-ledger-heading' className={refundStyles.cardTitle}>Conciliación de cancelaciones</h2>
        <p className={styles.hint}>Devoluciones confirmadas que pertenecen a cancelaciones.</p>
      </div>
    </header>
    <form className={styles.rangeForm} onSubmit={submit}>
      <div className={styles.period}>
        <ReportDateRangePicker label='Periodo' density='compact' value={period} onChange={setPeriod}
          disabled={!enabled || loading} error={invalid ? 'Elige un periodo válido de máximo 31 días.' : undefined} />
      </div>
      <Button type='submit' loading={loading} disabled={!enabled || loading || invalid}>Consultar periodo</Button>
      <p className={styles.hint}>Máximo 31 días.</p>
    </form>
    {ledger.error && <AlertInfo type='error' title='No se pudo consultar la conciliación' message={ledger.error.message} />}
    {(summary !== null || loading) && <>
      <div className={styles.metrics}>
        <FinancialMetricCard
          label='Conciliado internamente'
          value={formatMinor(summary?.confirmedVerifiedMinor)}
          description={refundCount(summary?.confirmedCount ?? 0)}
          icon='IconBanknote'
          tone='positive'
          emphasis='secondary'
          loading={loading}
          info='La devolución cuadra con su pago y sus movimientos. No confirma el extracto del proveedor de pagos.'
        />
        <FinancialMetricCard
          label='Por revisar'
          value={formatMinor(summary?.excludedUnverifiedMinor)}
          description={`${refundCount(pending)} · no se suma a lo conciliado`}
          icon='IconInfo'
          tone={pending > 0 ? 'warning' : 'neutral'}
          emphasis='secondary'
          loading={loading}
          info='Importe de devoluciones confirmadas cuyos registros no cuadran.'
        />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.filters}>
          <Stepper mode='line' compact ariaLabel='Mostrar'
            active={FILTERS.findIndex(option => option.value === filter)}
            onClick={index => { setFilter(FILTERS[index]?.value ?? 'all') }}
            steps={FILTERS.map(({ value, label }) =>
              <span key={value}>{label}{counts === null ? '' : ` (${counts[value]})`}</span>)} />
        </div>
        <p className={styles.hint}>Interna: cuadra con el pago y la caja. Proveedor: extracto de la pasarela.</p>
      </div>
      {!loading && rows.length === 0
        ? <ContextualEmptyState icon='IconDollar' title='Sin devoluciones' description='No hay devoluciones para el periodo o filtro elegido.' layout='stacked' />
        : narrow && !loading
          ? <ul className={styles.cardList} aria-label='Devoluciones'>
            {rows.map(row => <li key={row.refundId}>
              <div className={styles.cardHead}><strong>{row.saleReference}</strong><strong>{formatMinor(row.amountMinor)}</strong></div>
              <div className={styles.cardHead}><Method kind={row.paymentKind} /><Internal row={row} /></div>
              <dl className={styles.facts}>
                <div><dt>Confirmación</dt><dd>{confirmedAt(row)}</dd></div>
                <div><dt>Proveedor</dt><dd>{providerText(row)}</dd></div>
              </dl>
              {row.issues.length > 0 && <Issues row={row} />}
            </li>)}
          </ul>
          : <Table
            titles={COLUMNS}
            data={rows}
            loading={loading}
            enableKeyboardNav
            renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
              <Section key={row.refundId} columnWidth={titles}>
                <TableCell row={rowIndex} col={0}><strong>{row.saleReference}</strong></TableCell>
                <TableCell row={rowIndex} col={1}><span className={styles.date}>{confirmedAt(row)}</span></TableCell>
                <TableCell row={rowIndex} col={2}><Method kind={row.paymentKind} /></TableCell>
                <TableCell row={rowIndex} col={3}><Internal row={row} /></TableCell>
                <TableCell row={rowIndex} col={4}><Text color='gray-dark'>{providerText(row)}</Text></TableCell>
                <TableCell row={rowIndex} col={5}><Issues row={row} /></TableCell>
                <TableCell row={rowIndex} col={6}><span className={styles.amount}>{formatMinor(row.amountMinor)}</span></TableCell>
              </Section>
            ))}
          />}
    </>}
  </section>
}
