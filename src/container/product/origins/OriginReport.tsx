'use client'

import { useQuery } from '@apollo/client'
import {
  Button, EmptyData, formatExactMoney, Section, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import React, {
 useId, useMemo, useState 
} from 'react'

import { lotTitle } from './origins'
import styles from './origins.module.css'
import { GET_INVENTORY_ORIGIN_REPORT } from './queries'

interface OriginRow {
  key: string
  origin: string
  supplierName: string | null
  entered: number
  sold: number
  otherOut: number
  onHand: number
  blocked: number
  soldCost: string | null
  soldWithoutCost: number
}

const PERIODS = [7, 30, 90] as const
const DAY = 86_400_000

const COLUMNS: TableTitleColumn[] = [
  { id: 'origin', key: 'title', name: 'Origen', width: '1.6fr', minWidth: 180 },
  { id: 'entered', key: 'entered', name: 'Entraron', width: '.7fr', minWidth: 90, justify: 'flex-end' },
  { id: 'sold', key: 'sold', name: 'Vendidas o usadas en platos', width: '.7fr', minWidth: 90, justify: 'flex-end' },
  { id: 'otherOut', key: 'otherOut', name: 'Otras salidas', width: '.8fr', minWidth: 110, justify: 'flex-end' },
  { id: 'onHand', key: 'onHand', name: 'Quedan hoy', width: '.8fr', minWidth: 100, justify: 'flex-end' },
  { id: 'soldCost', key: 'soldCost', name: 'Costo de lo vendido', width: '1.1fr', minWidth: 150, justify: 'flex-end' }
]

/** Existencias por origen y proveedor en un periodo. No sustituye el costo contable, que usa el promedio. */
export const OriginReport = (): React.ReactElement | null => {
  const headingId = useId()
  const [days, setDays] = useState<number>(30)
  // El periodo se fija al elegirlo: recalcularlo en cada render repetiría la consulta.
  const range = useMemo(() => { const to = Date.now(); return { from: new Date(to - days * DAY).toISOString(), to: new Date(to + 60_000).toISOString() } }, [days])
  const { data, previousData, loading, error, refetch } = useQuery<{ inventoryOriginReport: { ready: boolean, rows: OriginRow[] } }>(GET_INVENTORY_ORIGIN_REPORT, { variables: range, fetchPolicy: 'cache-and-network' })
  const report = (data ?? previousData)?.inventoryOriginReport

  if (error && !report) {
    return error.networkError
      ? <div className={styles.report}><Text role='alert' size='sm'>No se pudo cargar el detalle por origen.</Text><Button onClick={() => { void refetch().catch(() => undefined) }} type='button'>Reintentar</Button></div>
      : null
  }
  if (report && !report.ready) { return null }
  const rows = (report?.rows ?? []).map(row => ({ ...row, id: row.key, title: lotTitle(row) }))

  return (
    <section aria-labelledby={headingId} className={styles.report}>
      <div className={styles.header}>
        <Text as='h2' id={headingId} size='lg' weight='bold'>Existencias por origen</Text>
        <div aria-label='Periodo' className={styles.period} role='group'>
          {PERIODS.map(value => <Button aria-pressed={days === value} key={value} onClick={() => setDays(value)} primary={days === value} type='button'>{`${value} días`}</Button>)}
        </div>
      </div>
      <Text as='p' color='gray-dark' size='sm'>El costo es el que tuvo cada entrada. Tus informes de ganancia usan el costo promedio, por eso pueden diferir.</Text>
      {rows.length === 0 && !loading
        ? <EmptyData description='Cuando entren o se vendan unidades, aparecerán aquí.' height={160} title='Sin existencias en este periodo' width={220} />
        : (
          <Table
            data={rows}
            loading={loading && !report}
            renderBody={(items: typeof rows, titles: TableTitleColumn[]) => items.map((row, index) => (
              <Section columnWidth={titles} key={row.id}>
                <TableCell col={0} row={index}>{row.title}</TableCell>
                <TableCell col={1} row={index}><span className={styles.number}>{row.entered}</span></TableCell>
                <TableCell col={2} row={index}><span className={styles.number}>{row.sold}</span></TableCell>
                <TableCell col={3} row={index}><span className={styles.number}>{row.otherOut}</span></TableCell>
                <TableCell col={4} row={index}><span className={styles.number}>{row.blocked > 0 ? `${row.onHand} (${row.blocked} apartadas)` : row.onHand}</span></TableCell>
                <TableCell col={5} row={index}><span className={styles.number}>{row.soldCost !== null ? formatExactMoney(row.soldCost) : row.soldWithoutCost > 0 ? `Falta el costo de ${row.soldWithoutCost}` : '—'}</span></TableCell>
              </Section>
            ))}
            titles={COLUMNS}
          />
          )}
    </section>
  )
}
