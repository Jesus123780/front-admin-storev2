'use client'

import {
 type FiscalEnvironment, type FiscalPeriodTotal, useFiscalPeriodSummary 
} from 'npm-pkg-hook'
import {
 ContextualEmptyState, ReportDateRangePicker, SegmentedControl, Skeleton 
} from 'pkg-components'
import { useMemo, useState } from 'react'

import { DOCUMENT_TYPE_LABEL } from '../../fiscal/catalog'
import { fiscalMoney } from '../../fiscal/presentation'
import {
 calendarDay, currentMonth, toCalendarDay 
} from '../accounting/format'
import styles from './styles.module.css'
import { periodView, type SummaryRow } from './summary'

const NO_TOTALS: readonly FiscalPeriodTotal[] = []
const ENVIRONMENTS = [{ value: 'PRODUCTION' as const, label: 'Producción' }, { value: 'TEST' as const, label: 'Pruebas' }]

const Group = ({ title, help, rows }: { title: string, help: string, rows: readonly SummaryRow[] }) => rows.length === 0 ? null : (
  <section aria-label={title} className={styles.card}>
    <h3 className={styles.heading}>{title}</h3>
    <p className={styles.meta}>{help}</p>
    <div className={styles.scroll}>
      <table className={styles.totals}>
        <thead><tr><th scope='col'>Documento</th><th scope='col'>Cantidad</th><th scope='col'>Impuestos</th><th scope='col'>Total</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.docType}><th scope='row'>{DOCUMENT_TYPE_LABEL[row.docType]}</th><td>{row.documents}</td><td>{fiscalMoney(row.taxes)}</td><td>{fiscalMoney(row.payable)}</td></tr>)}
        </tbody>
      </table>
    </div>
  </section>
)

/** Totales de lo expedido, por fecha de expedición. No reemplaza el informe de impuestos ni la contabilidad. */
export const PeriodSummary = () => {
  const [range, setRange] = useState(currentMonth)
  const [environment, setEnvironment] = useState<FiscalEnvironment | null>(null)
  const { totals: loaded, loading, error, refetch } = useFiscalPeriodSummary({ from: range.from, to: range.to })
  const totals = loaded ?? NO_TOTALS
  // Sin elección, el ambiente que tenga documentos: durante la habilitación, el de pruebas.
  const shown = environment ?? (totals.some(total => total.environment === 'PRODUCTION') || totals.length === 0 ? 'PRODUCTION' : 'TEST')
  const view = useMemo(() => periodView(totals, shown), [shown, totals])
  const from = calendarDay(range.from)
  const to = calendarDay(range.to)
  const empty = view.accepted.length + view.waiting.length + view.rejected.length === 0

  return (
    <div aria-busy={loading} className={styles.stack}>
      <div className={styles.filters}>
        <ReportDateRangePicker label='' onChange={value => { setRange({ from: toCalendarDay(value.startDate), to: toCalendarDay(value.endDate) }) }} value={from && to ? { startDate: from, endDate: to, preset: 'custom' } : null} />
        <SegmentedControl<FiscalEnvironment> ariaLabel='Ambiente' onChange={setEnvironment} options={ENVIRONMENTS} value={shown} />
      </div>
      {error && totals.length === 0 && !loading
        ? <ContextualEmptyState actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { refetch().catch(() => undefined) }, variant: 'primary' }]} description='Revisa la conexión con el servidor.' icon='IconWarning' title='No se pudo calcular el resumen' tone='error' />
        : loading && totals.length === 0
          ? <div aria-label='Calculando el resumen' role='status'><Skeleton height={120} numberObject={2} /></div>
          : empty
            ? <ContextualEmptyState description='Elige otro período u otro ambiente.' icon='IconInvoice' title='Sin documentos en este período' />
            : (
              <>
                <Group help={shown === 'TEST' ? 'Documentos de prueba, sin validez fiscal.' : 'Con respuesta de aceptación.'} rows={view.accepted} title={shown === 'TEST' ? 'Aceptados en pruebas' : 'Validados por la DIAN'} />
                <Group help='Expedidos, aún sin respuesta definitiva de la DIAN.' rows={view.waiting} title='Sin confirmar' />
                <Group help='Sin validez fiscal. Pueden tener un reemplazo entre los demás.' rows={view.rejected} title='Rechazados' />
                <p className={styles.meta}>Las notas aparecen con su propio valor y no se restan de las facturas.</p>
              </>
              )}
    </div>
  )
}
