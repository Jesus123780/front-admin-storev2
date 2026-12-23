'use client'

import { type DashboardFilterInput, useDashboardSummary } from 'npm-pkg-hook'

import { clientsPath } from '../../../../clients/route'
import { getComparisonLabel, getCurrencySymbol } from '../../utils/format'
import { DashboardMetricCard } from '../DashboardMetricCard'
import { WidgetError } from '../WidgetError'
import styles from './styles.module.css'

interface DashboardMetricGridProps {
  filter: DashboardFilterInput
  currency?: string
}

export const DashboardMetricGrid = ({ filter, currency }: DashboardMetricGridProps) => {
  const [summary, { loading, error, refetch }] = useDashboardSummary(filter)
  const comparison = getComparisonLabel(filter?.preset)
  if (error && !summary) {
    return <div className={styles.grid}><div className={styles.errorSpan}><WidgetError onRetry={refetch} /></div></div>
  }
  const common = { loading: loading && !summary }
  const symbol = getCurrencySymbol(currency)

  return (
    <div className={styles.grid}>
      <DashboardMetricCard
        {...common}
        breakdown={[
          { label: 'Ventas brutas', value: summary?.grossRevenue?.value },
          { label: 'Devoluciones', value: summary?.refunds?.value, negative: true },
          { label: 'Ingresos sin impuestos', value: summary?.revenueExcludingTax?.value }
        ]}
        comparisonLabel={comparison}
        currencySymbol={symbol}
        featured
        hint='Lo cobrado (con impuestos): ventas brutas del periodo menos las devoluciones confirmadas en el periodo, aunque sean de ventas de otros días. Puede ser negativo. Ingresos sin impuestos descuenta el IVA/INC recaudado, que no es ingreso del negocio.'
        iconName='IconDollar'
        isCurrency
        label='Ventas (cobrado)'
        metric={summary?.revenue}
        sparkline={summary?.revenueSparkline ?? []}
        value={summary?.revenue?.value}
      />
      <DashboardMetricCard
        {...common}
        breakdown={[
          { label: 'Ventas originales', value: summary?.grossOrders?.value },
          { label: 'Devueltas totalmente', value: summary?.fullyRefundedOrders?.value },
          { label: 'Ticket promedio al corte', value: summary?.averageTicket?.value, currency: true, hint: 'Neto de las ventas efectivas dividido entre su cantidad, con las devoluciones confirmadas hasta el fin del periodo.' },
          { label: 'Ticket neto actualizado a hoy', value: summary?.currentNetAverageTicket?.value, currency: true, hint: 'Descuenta también las devoluciones confirmadas después del fin del periodo.' }
        ]}
        comparisonLabel={comparison}
        currencySymbol={symbol}
        hint='Ventas concluidas del periodo que no fueron devueltas por completo. Una devolución parcial sigue contando. El ticket promedio al corte divide el neto de estas ventas entre su cantidad con las devoluciones confirmadas hasta el fin del periodo; el actualizado a hoy descuenta también las devoluciones posteriores.'
        iconName='IconShopping'
        iconTone='blue'
        label='Ventas efectivas'
        metric={summary?.orders}
        value={summary?.orders?.value}
      />
      <DashboardMetricCard {...common} actionLabel='Ver productos' compact href='/products/products?all=true' iconName='IconInventory' iconTone='purple' label='Productos' metric={summary?.products} subtitle='Catálogo activo' value={summary?.products?.value} />
      <DashboardMetricCard {...common} actionLabel='Ver clientes' compact href={clientsPath('active')} iconName='IconUser' iconTone='rose' label='Clientes activos' metric={summary?.activeCustomers} subtitle='Clientes activos registrados' value={summary?.activeCustomers?.value} />
    </div>
  )
}
