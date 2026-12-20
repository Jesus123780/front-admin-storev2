'use client'
import { useDashboardSummary } from 'npm-pkg-hook'
import PropTypes from 'prop-types'

import { getComparisonLabel, getCurrencySymbol } from '../../utils/format'
import { DashboardMetricCard } from '../DashboardMetricCard'
import { WidgetError } from '../WidgetError'
import styles from './styles.module.css'

export const DashboardMetricGrid = ({ filter, currency, periodLabel }) => {
  const [summary, { loading, error, refetch }] = useDashboardSummary(filter)
  const comparison = getComparisonLabel(filter?.preset)
  if (error && !summary) {return <div className={styles.grid}><div className={styles.errorSpan}><WidgetError onRetry={refetch}/></div></div>}
  const common = { loading: loading && !summary }
  return (
    <div className={styles.grid}>
      <DashboardMetricCard {...common} comparisonLabel={comparison} currencySymbol={getCurrencySymbol(currency)} breakdown={[{ label: 'Ventas brutas', value: summary?.grossRevenue?.value }, { label: 'Devoluciones', value: summary?.refunds?.value, negative: true }, { label: 'Ingresos sin impuestos', value: summary?.revenueExcludingTax?.value }]} hint='Lo cobrado (con impuestos): ventas brutas del periodo menos las devoluciones confirmadas en el periodo, aunque sean de ventas de otros días. Puede ser negativo. Ingresos sin impuestos descuenta el IVA/INC recaudado, que no es ingreso del negocio.' featured iconName='IconDollar' isCurrency label={periodLabel ? `Ventas (cobrado) - ${periodLabel}` : 'Ventas (cobrado)'} metric={summary?.revenue} sparkline={summary?.revenueSparkline ?? []} value={summary?.revenue?.value}/>
      <DashboardMetricCard {...common} breakdown={[{ label: 'Ventas originales', value: summary?.grossOrders?.value }, { label: 'Devueltas totalmente', value: summary?.fullyRefundedOrders?.value }, { label: 'Ticket promedio al corte', value: summary?.averageTicket?.value, currency: true }, { label: 'Ticket neto actualizado a hoy', value: summary?.currentNetAverageTicket?.value, currency: true }]} comparisonLabel={comparison} currencySymbol={getCurrencySymbol(currency)} hint='Ventas concluidas del periodo que no fueron devueltas por completo. Una devolución parcial sigue contando. El ticket promedio al corte divide el neto de estas ventas entre su cantidad con las devoluciones confirmadas hasta el fin del periodo; el actualizado a hoy descuenta también las devoluciones posteriores.' iconName='IconShopping' iconTone='blue' label='Ventas efectivas' metric={summary?.orders} value={summary?.orders?.value}/>
      <DashboardMetricCard {...common} iconName='IconInventory' iconTone='purple' label='Productos' metric={summary?.products} subtitle='Catálogo activo' value={summary?.products?.value}/>
      <DashboardMetricCard {...common} iconName='IconUser' iconTone='rose' label='Clientes activos' metric={summary?.activeCustomers} subtitle='Clientes activos registrados' value={summary?.activeCustomers?.value}/>
    </div>
  )
}
DashboardMetricGrid.propTypes = { filter: PropTypes.object.isRequired, currency: PropTypes.string, periodLabel: PropTypes.string }
