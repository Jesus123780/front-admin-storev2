'use client'

import {
  CounterAnimation, FinancialMetricCard, FinancialMetricGroup, FinancialMetricStack
} from 'pkg-components'

import { moneyCounter } from '../../finance/accounting/format'
import { formatCount, formatMoney } from './ProductActions'
import styles from './styles.module.css'

/** Indicadores del catálogo (servidor, todo el resultado filtrado sin el filtro de estado). */
export interface InventorySummary {
  total: number
  managed: number
  unmanaged: number
  available: number
  lowStock: number
  outOfStock: number
  overStock: number
  stockValue: number
}

export type StockFilterValue = '' | 'MANAGED' | 'UNMANAGED' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'AVAILABLE' | 'OVERSTOCK'

const INFO = {
  products: 'Productos activos que cumplen la búsqueda, la categoría y el filtro fiscal. No incluye productos eliminados.',
  value: 'Valor comercial: precio de venta × unidades físicas de los productos con control de stock. No es la valoración contable a costo.',
  low: 'Unidades vendibles (existencias menos lo que esperan mesas y pedidos y lo apartado por daño o vencimiento) iguales o menores al mínimo del producto o, si no tiene, al umbral de la tienda.',
  out: 'Productos con control de stock sin unidades vendibles (existencias menos lo que esperan mesas y pedidos y lo apartado por daño o vencimiento).',
  sold: 'Unidades de pedidos concluidos menos las devueltas o canceladas. Toda la tienda: no cambia con los filtros.',
  unprofitable: 'Según las ventas de los últimos 30 días (mismo cálculo de la tabla de rentabilidad): pérdida, sin ganancia o margen bajo el objetivo. No evalúa el precio contra el costo actual: eso está en la pestaña Rentabilidad de cada producto. Un producto sin datos suficientes no se cuenta y se informa aparte.'
}

/** Alerta de productos no rentables (solo con permiso de finanzas). */
export interface UnprofitableKpi {
  total: number | null
  /** Productos con ventas cuyo veredicto no se pudo calcular. */
  unknown: number
  taxedPeriod: boolean
  loading: boolean
  /** La consulta falló: no se muestra ningún conteo. */
  failed: boolean
  onOpen: () => void
}

/** Por qué hay productos sin evaluar (nunca se presentan como rentables). */
export const unknownReason = ({ unknown, taxedPeriod }: { unknown: number, taxedPeriod: boolean }): string =>
  `${formatCount(unknown)} ${unknown === 1 ? 'producto con ventas no se pudo evaluar' : 'productos con ventas no se pudieron evaluar'}: ${taxedPeriod
    ? 'las ventas con impuesto no tienen base sin impuestos por producto'
    : 'falta el costo de lo vendido'}.`

/** Texto, valor, tono y acción de la tarjeta; sin datos o con error nunca dice «ninguno». */
export const unprofitableCard = (kpi: UnprofitableKpi): { value: string, count: number | null, description: string, tone: 'danger' | 'warning' | 'neutral', actionable: boolean } => {
  if (kpi.total === null) {
    return { value: '—', count: null, description: kpi.failed ? 'No se pudo calcular' : 'Ventas de los últimos 30 días', tone: 'neutral', actionable: false }
  }
  if (kpi.total > 0) {
    return { value: formatCount(kpi.total), count: kpi.total, description: 'Según ventas de 30 días: pérdida o margen bajo', tone: 'danger', actionable: true }
  }
  if (kpi.unknown > 0) {
    return { value: '—', count: null, description: unknownReason(kpi), tone: 'warning', actionable: false }
  }

  return { value: formatCount(0), count: 0, description: 'Según ventas de 30 días: ninguno con pérdida ni margen bajo', tone: 'neutral', actionable: false }
}

/** Conteo animado; hereda tamaño y color de la tarjeta (jerarquía y tono semántico). */
const animatedCount = (value: number | null | undefined) => (
  <CounterAnimation
    align='start'
    animated
    ariaValueText={value == null ? 'Sin dato' : formatCount(value)}
    formatStyle='decimal'
    invalidValue='—'
    maximumFractionDigits={0}
    minimumFractionDigits={0}
    number={value ?? Number.NaN}
    size='1em'
    tone='inherit'
  />
)

const animatedMoney = (value: number | null | undefined) => (
  <CounterAnimation
    {...moneyCounter(value == null ? null : String(value))}
    align='start'
    size='1em'
    tone='inherit'
  />
)

interface ProductListKpisProps {
  summary: InventorySummary | null
  loading: boolean
  unitsSold: number | null
  unitsSoldLoading: boolean
  /** Filtro de estado activo: la tarjeta correspondiente se marca como seleccionada. */
  status: StockFilterValue
  onStatus: (status: StockFilterValue) => void
  /** Sin permiso de finanzas no se pasa y la tarjeta no existe. */
  unprofitable?: UnprofitableKpi | null
}

/**
 * Resumen de la pantalla Productos. Dos alcances distintos y declarados: el catálogo (cambia con la
 * búsqueda, la categoría y el filtro fiscal) y las ventas (toda la tienda). Stock bajo y Agotados
 * filtran el listado.
 */
export const ProductListKpis = ({ summary, loading, unitsSold, unitsSoldLoading, status, onStatus, unprofitable = null }: ProductListKpisProps) => {
  const filterAction = (target: StockFilterValue, label: string, count: number | undefined) => {
    const pressed = status === target
    if (!pressed && !count) {return undefined}
    return { label: pressed ? 'Quitar filtro' : label, onClick: () => onStatus(pressed ? '' : target), pressed }
  }
  const low = summary?.lowStock ?? 0
  const card = unprofitable ? unprofitableCard(unprofitable) : null
  const out = summary?.outOfStock ?? 0

  return (
    <section aria-label='Resumen de productos' className={styles.kpis}>
      <FinancialMetricGroup
        kind='balance'
        scope='Existencias a hoy · cambia con la búsqueda, la categoría y el filtro fiscal'
        scopeIcon='IconInventory'
        title='Catálogo'
      >
        <FinancialMetricCard
          description={summary
            ? `${formatCount(summary.managed)} con control de stock · ${formatCount(summary.unmanaged)} sin control`
            : 'Con y sin control de stock'}
          emphasis='primary'
          icon='IconBoxes'
          info={INFO.products}
          label='Productos'
          loading={loading}
          value={formatCount(summary?.total ?? null)}
          valueContent={animatedCount(summary?.total)}
        />
        <FinancialMetricCard
          description='Precio de venta × existencias'
          icon='IconWallet'
          info={INFO.value}
          label='Valor en stock'
          loading={loading}
          value={formatMoney(summary?.stockValue ?? null)}
          valueContent={animatedMoney(summary?.stockValue)}
        />
        <FinancialMetricStack ariaLabel='Alertas de inventario'>
          <FinancialMetricCard
            action={filterAction('LOW_STOCK', 'Ver stock bajo', summary?.lowStock)}
            description={low > 0 ? 'En o bajo el mínimo' : 'Ninguno bajo el mínimo'}
            emphasis='compact'
            icon='IconWarning'
            info={INFO.low}
            label='Stock bajo'
            loading={loading}
            tone={low > 0 ? 'warning' : 'neutral'}
            value={formatCount(summary?.lowStock ?? null)}
            valueContent={animatedCount(summary?.lowStock)}
          />
          <FinancialMetricCard
            action={filterAction('OUT_OF_STOCK', 'Ver agotados', summary?.outOfStock)}
            description={out > 0 ? 'Sin unidades vendibles' : 'Ninguno agotado'}
            emphasis='compact'
            icon='IconBox'
            info={INFO.out}
            label='Agotados'
            loading={loading}
            tone={out > 0 ? 'danger' : 'neutral'}
            value={formatCount(summary?.outOfStock ?? null)}
            valueContent={animatedCount(summary?.outOfStock)}
          />
        </FinancialMetricStack>
      </FinancialMetricGroup>

      <FinancialMetricGroup
        kind='balance'
        scope='Toda la tienda · no depende de los filtros'
        scopeIcon='IconSales'
        title='Ventas'
      >
        <FinancialMetricCard
          description='Concluidas menos devueltas'
          icon='IconSales'
          info={INFO.sold}
          label='Unidades vendidas'
          loading={unitsSoldLoading}
          value={formatCount(unitsSold)}
          valueContent={animatedCount(unitsSold)}
        />
        {card && unprofitable && (
          <FinancialMetricCard
            action={card.actionable ? { label: 'Ver productos', onClick: unprofitable.onOpen } : undefined}
            description={card.description}
            emphasis='compact'
            icon='IconWarning'
            info={INFO.unprofitable}
            label='No rentables (30 días)'
            loading={unprofitable.loading}
            tone={card.tone}
            value={card.value}
            valueContent={card.count === null ? undefined : animatedCount(card.count)}
          />
        )}
      </FinancialMetricGroup>
    </section>
  )
}
