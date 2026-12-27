import { useGetSalesAmountToday } from 'npm-pkg-hook'
import { CounterAnimation } from 'pkg-components'

import { useAccess } from '@/context/AccessContext'

import { formatCurrency } from '../../inventory/dashboard/utils/format'
import { canReadProfit } from '../profit/useTodayProfit'
import { ProfitDay, SalesDaySpark } from './main.profitDay'
import styles from './main.salesDay.module.css'

interface SalesDayProps {
    /** `mobile`: glanceable tile of the mobile dashboard (larger figure). */
    variant?: 'mobile'
    /** Muestra al lado la ganancia del día (solo con permiso de finanzas y dashboard). */
    showProfit?: boolean
}

export const SalesDay = ({ variant, showProfit = true }: SalesDayProps = {}) => {
    const { can } = useAccess()
    const withProfit = showProfit && canReadProfit(can)
    const [data, { loading }] = useGetSalesAmountToday()
    const total = data?.total ?? 0
    // El total puede llegar como texto exacto (centavos de importes grandes): se conserva para el valor final.
    const exact = typeof total === 'number' ? String(total) : String(total)
    const amount = Number.isFinite(Number(exact)) ? Number(exact) : 0

    const sales = (
        <>
            <span>Ventas del día:</span>
            {!loading && (
                <strong className={styles.amount} data-long={exact.length > 12}>
                    {/* es-CO con dos decimales siempre: centavos reales o ",00" (p. ej. $ 1.000.000,00). */}
                    <CounterAnimation
                        animated
                        animation='reel'
                        decimalSeparator=','
                        direction='decrease'
                        duration={900}
                        formatter={value => formatCurrency(value === amount ? exact : value)}
                        number={amount}
                        size='1em'
                        stagger={45}
                        tone='neutral'
                    />
                </strong>
            )}
        </>
    )

    return (
        <div className={styles.widget} data-variant={variant}>
            {withProfit
                ? (
                    <div className={styles.split}>
                        <div className={styles.figure} data-negative={amount < 0 || undefined}>{sales}<SalesDaySpark /></div>
                        <ProfitDay />
                    </div>
                )
                : sales}
        </div>
    )
}
