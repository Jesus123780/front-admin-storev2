'use client'

import { useAccess } from '@/context/AccessContext'

import { DashboardMetricCard } from '../../inventory/dashboard/components/DashboardMetricCard'
import { WidgetError } from '../../inventory/dashboard/components/WidgetError'
import { formatCurrency } from '../../inventory/dashboard/utils/format'
import { PROFIT_FORMAT } from '../../product/profitability/format'
import { VALUATION_PATH } from '../../purchases/invoices/register/ValuationRequiredNotice'
import { courierNoteOf, TODAY_PROFIT_HINT } from '../profit/todayProfit'
import { canReadProfit, useTodayProfit } from '../profit/useTodayProfit'

const ProfitDayDetail = () => {
    const { canOperation } = useAccess()
    const { today, loading, refreshing, failed, retry } = useTodayProfit()
    if (failed) { return <WidgetError onRetry={retry} /> }

    const margin = today?.margin ?? null
    // El costo queda fijo al vender: registrarlo ahora sirve para las próximas ventas, no para las de hoy.
    const subtitle = today?.notice
        ? `${today.notice} Registra el costo para que las próximas ventas sí cuenten.`
        : [
            refreshing ? 'Actualizando ganancia' : '',
            today?.hasMovement === false ? 'Aún no hay ventas hoy' : '',
            today ? courierNoteOf(today, formatCurrency) : '',
            today && today.change !== null ? `vs. ayer${today.comparedUntil ? ` hasta las ${today.comparedUntil}` : ''}` : '',
            margin === null ? '' : `Margen ${PROFIT_FORMAT.percent(margin)}`
        ].filter(Boolean).join(' · ')

    return (
        <DashboardMetricCard
            actionLabel='Registrar costos'
            breakdown={[
                { label: 'Ventas sin impuestos', value: today?.revenue },
                ...(today?.delivery
                    ? [{
                        label: 'Domicilios de tu negocio',
                        value: today.delivery,
                        hint: 'Lo que cobraste por domicilio para tu negocio, sin impuesto. No incluye lo que recoges para un domiciliario externo. Devolver o cancelar la venta no lo descuenta. Lo que le pagas al mensajero no se resta aquí: regístralo en gastos.'
                    }]
                    : []),
                { label: 'Costo de lo vendido', value: typeof today?.cost !== 'number' ? null : -today.cost },
                ...(today?.supplierAdjustment
                    ? [{
                        label: 'Ajuste por precio del proveedor',
                        value: -today.supplierAdjustment,
                        hint: 'La factura, nota crédito o devolución de un proveedor cambió el costo de productos que ya habías vendido. La diferencia cuenta hoy, el día en que se registró.'
                    }]
                    : [])
            ]}
            featured
            hint={TODAY_PROFIT_HINT}
            href={today?.notice && canOperation('openInventoryValuation') ? VALUATION_PATH : undefined}
            iconName='IconDollar'
            isCurrency
            label='Ganancia del día'
            loading={loading}
            metric={today && today.change !== null ? { percentageChange: today.change } : null}
            sparkline={today?.series ?? []}
            subtitle={subtitle}
            value={today?.profit}
        />
    )
}

/** Módulo de la ganancia de hoy: cifra, gráfica y de dónde sale. Sin permiso de finanzas y dashboard no consulta ni muestra nada. */
export const ProfitDayCard = () => {
    const { can } = useAccess()
    return canReadProfit(can) ? <ProfitDayDetail /> : null
}
