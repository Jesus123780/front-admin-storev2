import {
 CounterAnimation, Icon, Skeleton, Tooltip
} from 'pkg-components'

import { Sparkline } from '../../inventory/dashboard/components/Sparkline'
import { formatCurrency, formatPercentage } from '../../inventory/dashboard/utils/format'
import { PROFIT_FORMAT } from '../../product/profitability/format'
import {
 courierNoteOf, TODAY_PROFIT_HINT, type TodayProfit 
} from '../profit/todayProfit'
import { useTodayProfit } from '../profit/useTodayProfit'
import styles from './main.salesDay.module.css'

const detailOf = (today: TodayProfit): string => {
    const { margin, change, comparedUntil, delivery, hasMovement } = today
    if (!hasMovement) { return 'Aún no hay ventas hoy' }
    return [
        delivery ? `Incluye ${formatCurrency(delivery)} de domicilio` : '',
        courierNoteOf(today, formatCurrency),
        margin === null ? '' : `Margen ${PROFIT_FORMAT.percent(margin)}`,
        change === null ? '' : `${formatPercentage(change)} vs. ayer${comparedUntil ? ` hasta las ${comparedUntil}` : ''}`
    ].filter(Boolean).join(' · ')
}

/** Curva de ventas de hoy cuando la ganancia no se puede graficar, aunque se conozca su total; si se puede, la gráfica es la de ella. */
export const SalesDaySpark = () => {
    const { today } = useTodayProfit()
    if (!today || today.salesSeries.length < 2) { return null }
    return (
        <div className={styles.spark}>
            <Sparkline ariaLabel='Ventas acumuladas de hoy por hora' data={today.salesSeries} fill='currentColor' height={32} stroke='currentColor' width={200} />
        </div>
    )
}

/** Ganancia de hoy con su mini gráfica, al lado de «Ventas del día». Montar solo con `canReadProfit`. */
export const ProfitDay = () => {
    const { today, loading, failed, retry } = useTodayProfit()
    const profit = today?.profit ?? null
    const amount = profit ?? 0
    const courierNote = today && profit !== null ? courierNoteOf(today, formatCurrency) : ''
    const detail = today && profit !== null ? detailOf(today) : ''

    return (
        <div className={styles.figure} data-delivery={Boolean(today?.delivery || courierNote) || undefined} data-negative={amount < 0 || undefined}>
            <span className={styles.label}>
                Ganancia del día:
                <Tooltip portal position='bottom' text={[
                    today?.delivery ? `Incluye ${formatCurrency(today.delivery)} de domicilio.` : '',
                    courierNote && `${courierNote}.`,
                    TODAY_PROFIT_HINT
                ].filter(Boolean).join(' ')}>
                    <button aria-label='Qué es la ganancia del día' className={styles.hint} type='button'>
                        <Icon color='currentColor' icon='IconInfo' size={14} />
                    </button>
                </Tooltip>
            </span>
            {loading && <Skeleton height={24} width='70%' />}
            {!loading && (
                <strong className={styles.amount} data-long={formatCurrency(amount).length > 14}>
                    {profit === null
                        ? <span aria-label='Sin calcular'>—</span>
                        : (
                            <CounterAnimation
                                animated
                                animation='reel'
                                decimalSeparator=','
                                direction='decrease'
                                duration={900}
                                formatter={formatCurrency}
                                number={amount}
                                size='1em'
                                stagger={45}
                                tone={amount < 0 ? 'danger' : 'neutral'}
                            />
                        )}
                </strong>
            )}
            {today && today.series.length > 1 && (
                <div className={styles.spark}>
                    <Sparkline ariaLabel='Ganancia acumulada de hoy por hora' data={today.series} fill='currentColor' height={32} stroke='currentColor' width={200} />
                </div>
            )}
            {detail && <span className={styles.detail}>{detail}</span>}
            {today?.notice && <span className={styles.notice}>{today.notice}</span>}
            {failed && (
                <span className={styles.notice}>
                    No se pudo cargar. <button className={styles.retry} onClick={retry} type='button'>Reintentar</button>
                </span>
            )}
        </div>
    )
}
