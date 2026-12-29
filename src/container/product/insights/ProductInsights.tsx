'use client'

import { useQuery } from '@apollo/client'
import { useProductInventory } from 'npm-pkg-hook'
import {
  Column, LoaderSubItem, numberFormat, Text, TREND_COLORS, TrendChart, type TrendTooltipRow
} from 'pkg-components'
import React, {
 useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { GET_INVENTORY_MOVEMENTS } from '../origins/queries'
import { OriginProfitability } from '../origins/OriginProfitability'
import { StockOrigins } from '../origins/StockOrigins'
import { GET_PRODUCT_SALES_BY_MONTH, GET_PRODUCT_STOCK_MOVEMENTS_BY_MONTH } from './queries'
import { type DetailedStockMovement, RecentStockMovements } from './RecentStockMovements'
import { buildProductSalesChart, type ProductSalesByMonthData } from './sales-chart-model'
import { buildStockChart, type StockMonthData } from './stock-chart-model'
import styles from './styles.module.css'

const TIMEZONE = 'America/Bogota'
const KARDEX_PAGE = 10

/** Color y trazo por tipo de movimiento: la identidad no depende solo del color. */
const STOCK_STYLE = {
  entries: { color: TREND_COLORS.green, dash: 'solid' },
  sales: { color: TREND_COLORS.amber, dash: 'dashed' },
  refunds: { color: TREND_COLORS.blue, dash: 'dotted' },
  adjustments: { color: TREND_COLORS.slate, dash: 'dashed' }
} as const

const clockOf = (now: Date): { year: number, month: number } => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, year: 'numeric', month: 'numeric' }).formatToParts(now)

  return { year: Number(parts.find(part => part.type === 'year')?.value), month: Number(parts.find(part => part.type === 'month')?.value) }
}

interface ProductInsightsProps {
  pId: string
  /** Muestra el kardex (solo tiene sentido si el producto controla stock). Default: true. */
  showKardex?: boolean
  /** Cambia (p. ej. el stock) cuando el anfitrión registra una entrada: relee el kardex. */
  refreshKey?: number
  /** Una merma hecha desde el desglose cambió las existencias. */
  onApplied?: (stock: number) => void
}

/**
 * Rendimiento del producto: ventas netas por mes del año (misma gráfica en la edición y en "Ver producto") y
 * los últimos movimientos del kardex. Solo presenta lo que entregan el backend (ventas y devoluciones
 * confirmadas) y el kardex; no calcula cifras propias.
 * @param props - Ver {@link ProductInsightsProps}.
 * @returns La gráfica y el kardex.
 */
export const ProductInsights = ({ pId, showKardex = true, refreshKey = 0, onApplied }: ProductInsightsProps): React.ReactElement => {
  const [year, setYear] = useState(() => clockOf(new Date()).year)
  const clock = useMemo(() => clockOf(new Date()), [])
  const { data, loading, error } = useQuery<{ getProductSalesByMonth: ProductSalesByMonthData }>(GET_PRODUCT_SALES_BY_MONTH, {
    variables: { productId: pId, year },
    skip: !pId,
    fetchPolicy: 'cache-and-network'
  })
  const stock = useQuery<{ productStockMovementsByMonth: StockMonthData[] }>(GET_PRODUCT_STOCK_MOVEMENTS_BY_MONTH, {
    variables: { pId, year },
    skip: !pId || !showKardex,
    fetchPolicy: 'cache-and-network'
  })
  const { movements, loading: loadingMovements, error: movementsError, refetch: refetchMovements } = useProductInventory({ pId, skip: !pId || !showKardex, limit: 8 })
  // Kardex detallado (saldos, documento, usuario y lotes). Con un servidor anterior se usa el resumen de arriba.
  const kardex = useQuery<{ inventoryMovements: { items: DetailedStockMovement[], nextCursor: string | null } }>(GET_INVENTORY_MOVEMENTS, {
    variables: { unitId: pId, first: KARDEX_PAGE },
    skip: !pId || !showKardex,
    fetchPolicy: 'cache-and-network',
    notifyOnNetworkStatusChange: true
  })
  const detailed = kardex.data?.inventoryMovements
  const loadMore = (): void => {
    void kardex.fetchMore({
      variables: { after: detailed?.nextCursor },
      updateQuery: (previous, { fetchMoreResult }) => ({
        inventoryMovements: { ...fetchMoreResult.inventoryMovements, items: [...previous.inventoryMovements.items, ...fetchMoreResult.inventoryMovements.items] }
      })
    }).catch(() => undefined)
  }
  // Una entrada o ajuste hecho en la pantalla anfitriona cambia el stock: se relee el kardex.
  const seenKey = useRef(refreshKey)
  useEffect(() => {
    if (seenKey.current === refreshKey) { return }
    seenKey.current = refreshKey
    if (showKardex && pId) {
      // Apollo expone el fallo de la consulta en movementsError.
      void refetchMovements().catch(() => undefined)
      void stock.refetch()
      void kardex.refetch().catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  const onStockChanged = (units?: number): void => {
    void refetchMovements().catch(() => undefined)
    void kardex.refetch().catch(() => undefined)
    void stock.refetch()
    if (units !== undefined) { onApplied?.(units) }
  }

  const model = useMemo(() => (data?.getProductSalesByMonth ? buildProductSalesChart(data.getProductSalesByMonth, clock) : null), [data, clock])
  const stockModel = useMemo(
    () => (model && stock.data ? buildStockChart(stock.data.productStockMovementsByMonth, model.statuses) : null),
    [model, stock.data]
  )
  const money = useCallback((value: number): string => String(numberFormat(value) ?? ''), [])
  const tooltipRows = useCallback((index: number): TrendTooltipRow[] => {
    const month = model?.months[index]
    if (!model || !month || model.statuses[index] === 'future') { return [] }

    return [
      { id: 'units', label: 'Unidades vendidas', value: String(month.unitsSold) },
      { id: 'gross', label: 'Ventas brutas', value: money(month.grossRevenue) },
      { id: 'discounts', label: 'Descuentos', value: money(month.discountedRevenue) },
      { id: 'refunds', label: 'Unidades devueltas', value: String(month.refundedUnits) }
    ]
  }, [model, money])

  return (
    <Column className={styles.insights}>
      <div className={styles.header}>
        <Text size='md' weight='bold'>{`Ventas del producto ${year}`}</Text>
        <div className={styles.years}>
          <button aria-label='Año anterior' className={styles.yearButton} onClick={() => setYear(current => current - 1)} type='button'>‹</button>
          <Text size='sm'>{year}</Text>
          <button aria-label='Año siguiente' className={styles.yearButton} disabled={year >= clock.year} onClick={() => setYear(current => current + 1)} type='button'>›</button>
        </div>
      </div>
      {model && (
        <Text color='gray-dark' size='xs'>
          {`${model.totals.units} u. vendidas · ventas ${money(model.totals.sold)}${model.totals.refundedUnits > 0 ? ` · ${model.totals.refundedUnits} u. devueltas` : ''}. Valor de venta con el descuento de cada venta repartido, sin IVA excluido ni cortesías; las devoluciones se muestran en unidades y no se restan.`}
        </Text>
      )}
      {error && !model
        ? <Text color='error' size='sm'>No se pudieron cargar las ventas del producto.</Text>
        : !model
            ? <LoaderSubItem />
            : (
              <TrendChart
                ariaLabel={`Ventas mensuales del producto en ${year}`}
                emptyDescription='Cuando se venda este producto, sus ventas aparecerán aquí.'
                emptyTitle='Sin ventas en este año'
                formatAxisValue={value => (Math.abs(value) >= 1000 ? `${Math.round(value / 100) / 10} k` : String(value))}
                getTooltipRows={tooltipRows}
                labels={model.labels}
                pointKeys={model.labels.map(label => `${year}:${label}`)}
                pointStatuses={model.statuses}
                refreshing={loading}
                series={[{
                  id: 'sold', label: 'Ventas', values: model.sold, unit: 'money', color: TREND_COLORS.green, formatValue: value => money(value)
                }]}
                showLegend={false}
                tooltipLabels={model.tooltipLabels}
              />
              )}
      {showKardex && (
        <Column style={{ gap: 8 }}>
          <StockOrigins onChanged={onStockChanged} refreshKey={refreshKey} unitId={pId} />
          <OriginProfitability productId={pId} refreshKey={refreshKey} />
          <Text size='md' weight='bold'>{`Movimientos de inventario ${year}`}</Text>
          {model && stockModel && (
            <TrendChart
              ariaLabel={`Movimientos de inventario mensuales del producto en ${year}`}
              emptyDescription='Las entradas, ventas, devoluciones y ajustes de este producto aparecerán aquí.'
              emptyTitle='Sin movimientos en este año'
              getTooltipRows={() => []}
              integerAxis
              labels={model.labels}
              pointKeys={model.labels.map(label => `${year}:${label}`)}
              pointStatuses={model.statuses}
              refreshing={stock.loading}
              series={stockModel.series.map(item => ({
                id: item.id,
                label: item.label,
                values: item.values,
                unit: 'count',
                color: STOCK_STYLE[item.id].color,
                dash: STOCK_STYLE[item.id].dash,
                formatValue: (value: number) => `${value} u.`
              }))}
              tooltipLabels={model.tooltipLabels}
            />
          )}
          {detailed
            ? <RecentStockMovements error={Boolean(kardex.error)} loading={kardex.loading} movements={detailed.items} onLoadMore={detailed.nextCursor ? loadMore : undefined} />
            : <RecentStockMovements error={Boolean(movementsError)} loading={loadingMovements} movements={movements} />}
        </Column>
      )}
    </Column>
  )
}
