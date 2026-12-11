'use client'
import { usePurchaseTrend, useThirdParties } from 'npm-pkg-hook'
import {
 MetricTrendCard, TREND_COLORS,TrendChart 
} from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '../../context/AccessContext'
import styles from './styles.module.css'

export const PurchaseTrend = () => {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' })
  const [range, setRange] = useState({ from: today.slice(0,8)+'01', to: today })
  const [supplierId, setSupplierId] = useState('')
  const { canOperation } = useAccess()
  const suppliers = useThirdParties({ role: 'SUPPLIER', status: null, limit: 200, skip: !canOperation('thirdParties', 'QUERY') })
  const trend = usePurchaseTrend(range.from, range.to, supplierId || null)
  const money = (value: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 }).format(value)
  return <MetricTrendCard title='Tendencia de compras' description='Facturas menos notas crédito por fecha contable. No representa el saldo histórico de cuentas por pagar.' periodLabel={`${range.from} a ${range.to}`} status={trend.errorMessage ? 'error' : trend.loading && !trend.items.length ? 'loading' : 'ready'} errorMessage={trend.errorMessage ?? undefined} onRetry={() => {void trend.refetch()}} hero={{ label: 'Compras netas del periodo', value: money(Number(trend.total)) }} actions={<div className={styles.actionsRow}>
    <label className={styles.field}>Desde<input type='date' value={range.from} max={range.to} onChange={event => {if(event.target.value) {setRange(current => ({ ...current, from: event.target.value }))}}} /></label>
    <label className={styles.field}>Hasta<input type='date' value={range.to} min={range.from} max={today} onChange={event => {if(event.target.value) {setRange(current => ({ ...current, to: event.target.value }))}}} /></label>
    {canOperation('thirdParties', 'QUERY') && <label className={styles.field}>Proveedor<select value={supplierId} onChange={event => setSupplierId(event.target.value)}><option value=''>Todos</option>{suppliers.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
  </div>}>
    <TrendChart ariaLabel='Compras y notas crédito por día' labels={trend.items.map(item => item.date)} series={[
      { id: 'net', label: 'Compras netas', values: trend.items.map(item => item.net), unit: 'COP', color: TREND_COLORS.blue, formatValue: money },
      { id: 'credits', label: 'Notas crédito', values: trend.items.map(item => item.credits), unit: 'COP', color: TREND_COLORS.red, dash: 'dashed', formatValue: money }
    ]} />
  </MetricTrendCard>
}
