'use client'

import { useQuery } from '@apollo/client'
import {
  formatExactMoney, Section, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import React, {
  useEffect, useId, useRef
} from 'react'

import { useAccess } from '@/context/AccessContext'

import { lotTitle } from './origins'
import styles from './origins.module.css'
import { GET_PRODUCT_ORIGIN_PROFITABILITY } from './queries'

interface ProfitRow {
  key: string
  origin: string
  supplierName: string | null
  units: number
  unknownCostUnits: number
  provisional: boolean
  revenueExTax: number | null
  cost: number | null
  profit: number | null
  marginPct: number | null
}
interface ProfitView {
  ready: boolean
  rows: ProfitRow[]
  untracedSales: number
  untracedRevenue: number
  accountingProfit: number | null
  analyticProfit: number | null
}

const COLUMNS: TableTitleColumn[] = [
  { id: 'origin', key: 'title', name: 'Origen', width: '1.6fr', minWidth: 180 },
  { id: 'units', key: 'units', name: 'Vendidas', width: '.7fr', minWidth: 90, justify: 'flex-end' },
  { id: 'revenue', key: 'revenueExTax', name: 'Ingreso sin impuesto', width: '1fr', minWidth: 150, justify: 'flex-end' },
  { id: 'cost', key: 'cost', name: 'Costo de entrada', width: '1fr', minWidth: 140, justify: 'flex-end' },
  { id: 'profit', key: 'profit', name: 'Te dejó', width: '1fr', minWidth: 130, justify: 'flex-end' }
]
const money = (value: number | null): string => value === null ? '—' : formatExactMoney(value.toFixed(2))

/**
 * Cuánto dejó cada procedencia con el costo real de sus entradas. No es la ganancia de los reportes: cuenta las ventas del periodo
 * menos todo lo devuelto hasta hoy y sin complementos; los reportes restan cada devolución en su fecha y sí los incluyen.
 */
export const OriginProfitability = ({ productId, refreshKey = 0 }: { productId: string, refreshKey?: number }): React.ReactElement | null => {
  const headingId = useId()
  const { canOperation } = useAccess()
  const allowed = canOperation('getProductOriginProfitability', 'QUERY')
  const { data, refetch } = useQuery<{ getProductOriginProfitability: ProfitView }>(GET_PRODUCT_ORIGIN_PROFITABILITY, {
    variables: { productId }, skip: !allowed || !productId, fetchPolicy: 'cache-and-network'
  })
  // Cualquier cambio posterior al montaje relee, también quedar en 0 existencias.
  const seenKey = useRef(refreshKey)
  useEffect(() => {
    if (seenKey.current === refreshKey) { return }
    seenKey.current = refreshKey
    if (allowed) { void refetch().catch(() => undefined) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])
  const view = data?.getProductOriginProfitability
  // Sin permiso, sin la migración o sin ventas con origen conocido no hay nada que mostrar.
  if (!view?.ready || view.rows.length === 0) { return null }
  const rows = view.rows.map(row => ({ ...row, id: row.key, title: lotTitle(row) }))

  return (
    <section aria-labelledby={headingId} className={styles.root}>
      <div className={styles.header}>
        <Text as='h3' id={headingId} size='md' weight='bold'>Cuánto te dejó cada origen</Text>
        <Text color='gray-dark' size='sm'>Últimos 90 días</Text>
      </div>
      <Table
        data={rows}
        renderBody={(items: typeof rows, titles: TableTitleColumn[]) => items.map((row, index) => (
          <Section columnWidth={titles} key={row.id}>
            <TableCell col={0} row={index}>{row.title}</TableCell>
            <TableCell col={1} row={index}><span className={styles.number}>{row.units}</span></TableCell>
            <TableCell col={2} row={index}><span className={styles.number}>{money(row.revenueExTax)}</span></TableCell>
            <TableCell col={3} row={index}><span className={styles.number}>{row.cost === null ? `Falta el costo de ${row.unknownCostUnits}` : `${money(row.cost)}${row.provisional ? ' (falta factura)' : ''}`}</span></TableCell>
            <TableCell col={4} row={index}><span className={styles.number}>{row.profit === null ? '—' : `${money(row.profit)}${row.marginPct === null ? '' : ` · ${row.marginPct} %`}`}</span></TableCell>
          </Section>
        ))}
        titles={COLUMNS}
      />
      <Text as='p' color='gray-dark' size='sm'>
        {view.analyticProfit !== null && view.accountingProfit !== null
          ? `Con el costo de cada entrada ganaste ${money(view.analyticProfit)}. Con el costo promedio, esas mismas ventas dejan ${money(view.accountingProfit)}.`
          : 'El costo es el que tuvo cada entrada; tus reportes de ganancia usan el costo promedio.'}
        {' Cuenta las ventas de los últimos 90 días menos lo devuelto hasta hoy, sin complementos; por eso puede no coincidir con tus reportes.'}
        {view.untracedSales > 0 && ` No incluye ${view.untracedSales === 1 ? '1 venta' : `${view.untracedSales} ventas`} sin origen conocido${view.untracedRevenue === 0 ? `, que no ${view.untracedSales === 1 ? 'suma' : 'suman'} ingresos` : ` (${money(view.untracedRevenue)})`}.`}
      </Text>
    </section>
  )
}

