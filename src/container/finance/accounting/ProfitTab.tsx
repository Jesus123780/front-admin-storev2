'use client'
import { gql, useQuery } from '@apollo/client'
import {
  AlertInfo, CounterAnimation, FinancialLedger, type FinancialLedgerRow, Skeleton, StatusTag, Text
} from 'pkg-components'
import React from 'react'

import { moneyCounter } from './format'
import styles from './styles.module.css'

export const PROFIT_AND_LOSS = gql`
  query ProfitAndLoss($from: String!, $to: String!) {
    profitAndLoss(from: $from, to: $to) {
      from to operatingRevenue salesReturns netRevenue costOfSales costRecorded
      grossProfit expenses recordedExpenses productionTransfer operatingProfit otherIncome netProfit grossMargin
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
  /** Gastos antes de descontar lo trasladado a productos preparados. */
  recordedExpenses: string
  /** Costo de lo preparado que pasó de los gastos al inventario. */
  productionTransfer: string
  operatingProfit: string
  otherIncome: string
  netProfit: string
  grossMargin: string | null
  /** H10: true mientras el resultado no sea una utilidad definitiva (p. ej. sin costo de ventas). */
  incomplete: boolean
  incompleteReasons: string[]
}

/** Motivos que envía el backend (report-data.helpers PL_REASON_*). */
export const PL_REASON_NO_COST = 'sin costo de ventas'
export const PL_REASON_UNCOSTED = 'unidades vendidas sin costo registrado'

/** H10 (RT-02-01): mismos rótulos que el backend (report-data.helpers profitAndLossLabels); sin costo no hay "Utilidad". */
const labelsFor = (incomplete: boolean) => incomplete
  ? {
      gross: 'Ingresos netos (sin costo de ventas)',
      operating: 'Ingresos operacionales menos gastos (sin costo de ventas)',
      net: 'Ingresos menos gastos registrados (sin costo de ventas)'
    }
  : { gross: 'Utilidad bruta', operating: 'Utilidad operacional', net: 'Utilidad del periodo' }

const hasTransfer = (pl: ProfitAndLoss): boolean => Number(pl.productionTransfer) !== 0

/**
 * Filas del estado de resultados. Las deducciones llegan positivas y FinancialLedger les antepone «−»
 * (nunca «−$0»); los subtotales y el resultado conservan el signo que calculó el backend.
 */
export const profitRows = (pl: ProfitAndLoss): FinancialLedgerRow[] => {
  const label = labelsFor(pl.incomplete)
  return [
    { key: 'revenue', label: 'Ingresos operacionales (ventas y domicilios)', value: pl.operatingRevenue, unit: 'MONEY', effect: 'ADD', hint: 'Ventas y domicilios propios. El IVA, el impuesto al consumo y las propinas no son ingreso.' },
    { key: 'returns', label: 'Devoluciones en ventas', value: pl.salesReturns, unit: 'MONEY', effect: 'SUBTRACT' },
    { key: 'net-revenue', label: 'Ingresos operacionales netos', value: pl.netRevenue, unit: 'MONEY', effect: 'TOTAL', emphasis: 'strong' },
    {
      key: 'cost',
      label: 'Costo de ventas (6)',
      value: pl.costOfSales,
      unit: 'MONEY',
      effect: 'SUBTRACT',
      ...(pl.incompleteReasons.includes(PL_REASON_NO_COST)
        ? { tag: { label: 'Sin costo registrado', tone: 'review' as const } }
        : pl.incompleteReasons.includes(PL_REASON_UNCOSTED) ? { tag: { label: 'Costo parcial', tone: 'review' as const } } : {})
    },
    { key: 'gross', label: label.gross, value: pl.grossProfit, unit: 'MONEY', effect: 'TOTAL', emphasis: 'strong' },
    { key: 'expenses', label: 'Gastos (5)', value: pl.recordedExpenses, unit: 'MONEY', effect: 'SUBTRACT', hint: 'Incluye el redondeo de efectivo (5395).' },
    ...(hasTransfer(pl)
      ? [{ key: 'production', label: 'Costo trasladado a productos preparados', value: pl.productionTransfer, unit: 'MONEY' as const, effect: 'ADD' as const, hint: 'Lo que costó preparar productos pasó de los gastos al inventario.' }]
      : []),
    { key: 'operating', label: label.operating, value: pl.operatingProfit, unit: 'MONEY', effect: 'TOTAL', emphasis: 'strong' },
    { key: 'other', label: 'Otros ingresos', value: pl.otherIncome, unit: 'MONEY', effect: 'ADD' },
    { key: 'net', label: label.net, value: pl.netProfit, unit: 'MONEY', effect: 'TOTAL', emphasis: 'total' }
  ]
}

/** Income statement from the journal: taxes payable and tips are not revenue. */
export function ProfitTab ({ range }: { range: { from: string, to: string } }) {
  const query = useQuery<{ profitAndLoss: ProfitAndLoss }>(PROFIT_AND_LOSS, { variables: range, fetchPolicy: 'cache-and-network' })
  const pl = query.data?.profitAndLoss

  if (query.error) {return <AlertInfo message={`No fue posible cargar el estado de resultados. ${query.error.message}`} role='alert' type='error' />}
  if (!pl) {return <div aria-busy='true' aria-label='Cargando estado de resultados' className={styles.panel}><Skeleton height={44} numberObject={6} /></div>}

  const label = labelsFor(pl.incomplete)

  return (
    <section aria-labelledby='profit-title' className={styles.panel}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' id='profit-title' size='lg' weight='bold'>Estado de resultados</Text>
          <Text as='p' color='gray-dark' size='sm'>Calculado desde el libro diario del periodo.</Text>
        </div>
        <StatusTag label={pl.incomplete ? 'Resultado incompleto' : 'Resultado completo'} size='md' tone={pl.incomplete ? 'review' : 'success'} />
      </header>

      {pl.incomplete && (
        <AlertInfo
          message={`Resultado incompleto (${pl.incompleteReasons.join('; ')}): la diferencia entre ingresos y gastos no es una utilidad definitiva.`}
          role='status'
          type='warning'
        />
      )}

      {hasTransfer(pl) && (
        <AlertInfo
          message='El costo de lo que preparaste pasó de los gastos al inventario. Si no registraste como gasto los insumos y la preparación, este resultado aparece más alto de lo real.'
          role='status'
          type='warning'
        />
      )}

      <div className={styles.metrics}>
        <div className={styles.tile}>
          <Text as='p' color='gray-dark' size='sm'>Ingresos operacionales netos</Text>
          <CounterAnimation {...moneyCounter(pl.netRevenue)} />
        </div>
        <div className={styles.tile}>
          <Text as='p' color='gray-dark' size='sm'>{label.net}</Text>
          <CounterAnimation {...moneyCounter(pl.netProfit)} />
        </div>
        <div aria-label='Margen bruto' className={styles.tile} role='group'>
          <Text as='p' color='gray-dark' size='sm'>Margen bruto</Text>
          <CounterAnimation
            animated
            animation='reel'
            ariaValueText={pl.grossMargin === null ? 'No disponible' : `${pl.grossMargin} %`}
            duration={900}
            invalidValue='No disponible'
            maximumFractionDigits={2}
            minimumFractionDigits={2}
            number={pl.grossMargin === null ? Number.NaN : Number(pl.grossMargin)}
            numberformat={false}
            size='24px'
            stagger={45}
            suffix=' %'
            tone='neutral'
          />
          <Text as='p' color='gray-dark' size='xs'>
            {pl.grossMargin !== null ? 'Utilidad bruta sobre ingresos netos' : pl.incomplete ? 'Requiere el costo de todas las unidades vendidas' : 'Sin ingresos netos en el periodo'}
          </Text>
        </div>
      </div>

      <div className={styles.statement}>
        <FinancialLedger label='Estado de resultados' rows={profitRows(pl)} />
      </div>

      <Text as='p' color='gray-dark' size='sm'>
        El IVA (2408), el impuesto al consumo (2495) y las propinas (2380) no son ingreso.
        {pl.incompleteReasons.includes(PL_REASON_NO_COST)
          ? ' Aún no hay costo de ventas registrado: la utilidad no lo descuenta y el margen no está disponible.'
          : pl.incompleteReasons.includes(PL_REASON_UNCOSTED)
            ? ' Hay unidades vendidas sin costo: el costo de ventas está incompleto y el margen no está disponible.'
            : ''}
      </Text>
    </section>
  )
}
