'use client'

import {
  type DashboardFilterInput,
  type DashboardProfitabilityDimension,
  type DashboardProfitabilityOrder,
  type DashboardProfitabilityRow,
  isCoveragePartial,
  useDashboardProfitability
} from 'npm-pkg-hook'
import {
  Button, NewSelect, NumberFormat, StatusTag, Table, TableCell, Text, Tooltip
} from 'pkg-components'
import {
 type ComponentProps, type ReactNode, useEffect, useState
} from 'react'

import { formatCount, formatNumber } from '../../utils/format'
import { FINANCIAL_PAGE_SIZE } from './financialConfig'
import styles from './financialMetrics.module.css'

interface ProfitabilityTableProps {
  filter: DashboardFilterInput | undefined
  currency: string
}

const DIMENSIONS: ReadonlyArray<{ value: DashboardProfitabilityDimension, label: string, column: string }> = [
  { value: 'PRODUCT', label: 'Por producto', column: 'Producto' },
  { value: 'CATEGORY', label: 'Por categoría', column: 'Categoría' }
]

const ORDERS: Array<{ value: DashboardProfitabilityOrder, label: string }> = [
  { value: 'PROFIT_DESC', label: 'Mayor utilidad' },
  { value: 'PROFIT_ASC', label: 'Menor utilidad' },
  { value: 'MARGIN_ASC', label: 'Menor margen' }
]

const column = (id: string, name: string, width: string, minWidth: number) => ({
  id, name, width, minWidth, sortable: false, draggable: false, resizable: false
})

const percent = (value: number | null): string => (value === null ? '—' : `${formatNumber(value)} %`)

const money = (value: number | null, currency: string) => (
  value === null
    ? <Text color='gray-dark' size='sm'>—</Text>
    : <NumberFormat currency={currency} hideZeroCents={false} value={value.toFixed(2)} />
)

const explain = (text: string, node: ReactNode) => (
  <Tooltip portal position='top' text={text}>
    <span>{node}</span>
  </Tooltip>
)

const TIP = {
  revenue: 'Ventas netas sin impuestos del periodo.',
  cost: 'Costo de las unidades vendidas, según el costo registrado.',
  profit: 'Ingreso sin impuestos menos costo.',
  margin: 'Utilidad bruta dividida entre el ingreso sin impuestos.',
  markup: 'Utilidad bruta dividida entre el costo.',
  share: 'Parte de la utilidad total del periodo que aporta esta fila.',
  belowCost: 'El precio neto es menor que el costo: cada venta deja pérdida.',
  unknownCost: (units: number) => `${formatCount(units)} unidades sin costo registrado. El costo y la utilidad pueden estar incompletos.`
} as const

/**
 * Profitability by product or category for the period, worst or best first.
 * Costs the server does not know are shown as missing (never zero) and flagged
 * "Costo incompleto"; rows selling under their cost are flagged "Bajo el costo".
 *
 * @param props - Period filter and currency.
 * @returns The table with its controls and pager.
 */
export const ProfitabilityTable = ({ filter, currency }: ProfitabilityTableProps) => {
  const [dimension, setDimension] = useState<DashboardProfitabilityDimension>('PRODUCT')
  const [order, setOrder] = useState<DashboardProfitabilityOrder>('PROFIT_DESC')
  const [page, setPage] = useState(0)

  const [data, {
    loading, error, refetch, refreshing
  }] = useDashboardProfitability(filter ?? {}, {
    dimension,
    order,
    limit: FINANCIAL_PAGE_SIZE,
    offset: page * FINANCIAL_PAGE_SIZE,
    skip: !filter
  })

  // A new period starts again from the first page.
  const filterKey = JSON.stringify(filter ?? null)
  useEffect(() => { setPage(0) }, [filterKey])

  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / FINANCIAL_PAGE_SIZE))
  const nameColumn = DIMENSIONS.find((item) => item.value === dimension)?.column ?? 'Producto'

  // The last row of the last page can disappear: go back to the last page that exists.
  useEffect(() => {
    if (!loading && !error && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [loading, error, page, totalPages])

  const titles: ComponentProps<typeof Table>['titles'] = [
    column('name', nameColumn, '1.6fr', 160),
    column('units', 'Unidades', '0.6fr', 72),
    column('revenue', 'Ingreso s/ imp.', '1fr', 116),
    column('cost', 'Costo', '1fr', 96),
    column('profit', 'Utilidad bruta', '1fr', 110),
    column('margin', 'Margen', '0.7fr', 80),
    column('markup', 'Markup', '0.7fr', 80),
    column('share', '% utilidad', '0.7fr', 90),
    column('status', 'Estado', '1fr', 120)
  ]

  const renderRows: ComponentProps<typeof Table>['renderBody'] = (items, _titles, firstIndex) =>
    items.map((item: DashboardProfitabilityRow, index: number) => {
      const row = firstIndex + index
      return (
        <div className={styles.row} key={`${item.id ?? item.name ?? 'row'}-${row}`} role='row'>
          <TableCell col={0} row={row}><Text>{item.name ?? 'Sin nombre'}</Text></TableCell>
          <TableCell col={1} row={row}><Text>{formatCount(item.units)}</Text></TableCell>
          <TableCell col={2} row={row}>{explain(TIP.revenue, money(item.revenueExTax, currency))}</TableCell>
          <TableCell col={3} row={row}>{explain(TIP.cost, money(item.cost, currency))}</TableCell>
          <TableCell col={4} row={row}>{explain(TIP.profit, money(item.profit, currency))}</TableCell>
          <TableCell col={5} row={row}>{explain(TIP.margin, <Text>{percent(item.marginPct)}</Text>)}</TableCell>
          <TableCell col={6} row={row}>{explain(TIP.markup, <Text>{percent(item.markupPct)}</Text>)}</TableCell>
          <TableCell col={7} row={row}>{explain(TIP.share, <Text>{percent(item.profitSharePct)}</Text>)}</TableCell>
          <TableCell col={8} row={row}>
            <div className={styles.tags}>
              {item.belowCost && explain(TIP.belowCost, <StatusTag label='Bajo costo' size='sm' tone='failed' />)}
              {item.unknownCostUnits > 0 && explain(TIP.unknownCost(item.unknownCostUnits), <StatusTag label='Sin costo' size='sm' tone='review' />)}
            </div>
          </TableCell>
        </div>
      )
    })

  return (
    <section aria-label='Rentabilidad por producto y categoría' className={styles.table}>
      <div className={styles.toolbar}>
        <Text as='h3' weight='bold'>Rentabilidad por producto / categoría</Text>
        <div aria-label='Agrupar por' className={styles.toolbar} role='group'>
          {DIMENSIONS.map((item) => (
            <Button
              aria-pressed={dimension === item.value}
              key={item.value}
              onClick={() => { setDimension(item.value); setPage(0) }}
              primary={dimension === item.value}
              type='button'
            >
              {item.label}
            </Button>
          ))}
        </div>
        <NewSelect
          getOptionLabel={(option: { label: string }) => option.label}
          getOptionValue={(option: { value: string }) => option.value}
          onValueChange={(value) => { setOrder(String(value) as DashboardProfitabilityOrder); setPage(0) }}
          options={ORDERS}
          title='Ordenar por'
          value={order}
        />
      </div>

      {error && !data
        ? (
          <div className={styles.errorBox} role='alert'>
            <Text>No se pudo cargar la rentabilidad.</Text>
            <Button onClick={() => { void refetch() }} type='button'>Reintentar</Button>
          </div>
          )
        : (
          <>
            <Table
              data={rows}
              enableColumnFormatting={false}
              loading={loading && !data}
              renderBody={renderRows}
              titles={titles}
            />
            {!loading && rows.length === 0 && (
              <Text color='gray-dark' role='status' size='sm'>No hay ventas con rentabilidad calculable en este periodo.</Text>
            )}
          </>
          )}

      {data && isCoveragePartial(data.coverage) && (
        <Text color='gray-dark' role='status' size='sm'>
          Costo incompleto en parte de las ventas: {formatCount(data.coverage?.unknownCostUnits ?? 0)} unidades sin costo conocido.
        </Text>
      )}
      {data?.notes?.map((note) => <Text color='gray-dark' key={note} size='sm'>{note}</Text>)}

      {total > 0 && (
        <div className={styles.pager}>
          <Text aria-live='polite' color='gray-dark' role='status' size='sm'>
            Página {Math.min(page, totalPages - 1) + 1} de {totalPages} · {formatCount(total)} {total === 1 ? 'fila' : 'filas'}{refreshing ? ' · actualizando' : ''}
          </Text>
          {totalPages > 1 && (
            <>
              <Button disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} type='button'>Anterior</Button>
              <Button disabled={page >= totalPages - 1 || loading} onClick={() => setPage((current) => current + 1)} type='button'>Siguiente</Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
