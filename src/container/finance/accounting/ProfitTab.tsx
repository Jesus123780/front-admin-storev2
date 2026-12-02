'use client'
import { gql, useQuery } from '@apollo/client'
import React from 'react'

import cash from '../cash/styles.module.css'
import { formatMoney, isZero } from './format'
import styles from './styles.module.css'

export const PROFIT_AND_LOSS = gql`
  query ProfitAndLoss($from: String!, $to: String!) {
    profitAndLoss(from: $from, to: $to) {
      from to operatingRevenue salesReturns netRevenue costOfSales costRecorded
      grossProfit expenses operatingProfit otherIncome netProfit grossMargin
      incomplete incompleteReasons
    }
  }
`

/** Exact decimal strings computed by the backend from the journal (R3.04). */
export interface ProfitAndLoss {
  from: string
  to: string
  operatingRevenue: string
  salesReturns: string
  netRevenue: string
  costOfSales: string
  costRecorded: boolean
  grossProfit: string
  expenses: string
  operatingProfit: string
  otherIncome: string
  netProfit: string
  grossMargin: string | null
  /** H10: true mientras el resultado no sea una utilidad definitiva (p. ej. sin costo de ventas). */
  incomplete: boolean
  incompleteReasons: string[]
}

/** "832.41" → "-832.41" on the text, never through floating point (deductions are shown negative). */
const negate = (value: string): string => {
  if (isZero(value)) {return value}
  return value.startsWith('-') ? value.slice(1) : `-${value}`
}

/** H10 (RT-02-01): mismos rótulos que el backend (report-data.helpers profitAndLossLabels); sin costo no hay "Utilidad". */
const labelsFor = (incomplete: boolean) => incomplete
  ? {
      gross: 'Ingresos netos (sin costo de ventas)',
      operating: 'Ingresos operacionales menos gastos (sin costo de ventas)',
      net: 'Ingresos menos gastos registrados (sin costo de ventas)'
    }
  : { gross: 'Utilidad bruta', operating: 'Utilidad operacional', net: 'Utilidad del periodo' }

/** Income statement from the journal: taxes payable and tips are not revenue. */
export function ProfitTab ({ range }: { range: { from: string, to: string } }) {
  const query = useQuery<{ profitAndLoss: ProfitAndLoss }>(PROFIT_AND_LOSS, { variables: range, fetchPolicy: 'cache-and-network' })
  const pl = query.data?.profitAndLoss

  if (query.error) {return <p className={cash.error} role='alert'>No fue posible cargar el estado de resultados. {query.error.message}</p>}
  if (!pl) {return <p className={styles.muted}>Cargando estado de resultados…</p>}

  const label = labelsFor(pl.incomplete)
  const lines: Array<{ label: string, value: string, total?: boolean }> = [
    { label: 'Ingresos operacionales (ventas y domicilios)', value: pl.operatingRevenue },
    { label: 'Devoluciones en ventas', value: negate(pl.salesReturns) },
    { label: 'Ingresos operacionales netos', value: pl.netRevenue, total: true },
    { label: pl.costRecorded ? 'Costo de ventas (6)' : 'Costo de ventas (6) — sin costo registrado', value: negate(pl.costOfSales) },
    { label: label.gross, value: pl.grossProfit, total: true },
    { label: 'Gastos (5, incluye redondeo 5395)', value: negate(pl.expenses) },
    { label: label.operating, value: pl.operatingProfit, total: true },
    { label: 'Otros ingresos', value: pl.otherIncome },
    { label: label.net, value: pl.netProfit, total: true }
  ]

  return (
    <section className={cash.card} aria-labelledby='profit-title'>
      <div className={styles.cardHead}>
        <h2 id='profit-title'>Estado de resultados</h2>
        <span className={styles.muted}>
          Margen bruto: {pl.grossMargin === null ? 'no disponible' : `${pl.grossMargin} %`}
        </span>
      </div>
      {pl.incomplete && (
        <p className={cash.error} role='status'>
          Resultado incompleto ({pl.incompleteReasons.join('; ')}): la diferencia entre ingresos y gastos no es una utilidad definitiva.
        </p>
      )}
      <div className={cash.tableWrap}>
        <table className={styles.table}>
          <tbody>
            {lines.map(line => (
              <tr key={line.label}>
                {line.total ? <th scope='row'>{line.label}</th> : <td>{line.label}</td>}
                <td className={styles.num}>{formatMoney(line.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.muted}>
        Calculado desde el libro diario. El IVA (2408), el impuesto al consumo (2495) y las propinas (2380) no son ingreso.
        {pl.costRecorded ? '' : ' Aún no hay costo de ventas registrado: la utilidad no lo descuenta y el margen no está disponible.'}
      </p>
    </section>
  )
}
