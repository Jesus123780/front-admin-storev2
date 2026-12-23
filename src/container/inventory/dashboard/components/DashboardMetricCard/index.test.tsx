import { render, screen } from '@testing-library/react'
import React from 'react'

import { DashboardMetricCard } from './index'


describe('DashboardMetricCard', () => {
  it('renders currency and label', () => {
    render(<DashboardMetricCard label='Ingresos' iconName='IconDollar' isCurrency value={15000}/>)
    // CounterAnimation expone el importe final exacto a lectores de pantalla.
    expect(screen.getByText('$ 15.000,00')).toBeInTheDocument()
    expect(screen.getByText('Ingresos')).toBeInTheDocument()
  })
  it('una tarjeta con destino navega a su listado', () => {
    render(<DashboardMetricCard actionLabel='Ver productos' compact href='/products/products' iconName='IconInventory' label='Productos' value={1}/>)
    expect(screen.getByRole('link', { name: 'Ver productos: Productos' })).toHaveAttribute('href', '/products/products')
  })
  it('la tendencia es una curva suave (cúbica), no una poligonal con picos', () => {
    render(<DashboardMetricCard featured label='Ventas' iconName='IconDollar' value={10} sparkline={[0, 0, 10, 0, 0]} />)
    const line = screen.getByRole('img', { name: 'Tendencia de Ventas' }).querySelector('path[stroke-width="2"]')
    expect(line?.getAttribute('d')).toMatch(/ C/)
    expect(line?.getAttribute('d')).not.toMatch(/ L/)
  })
  it('preserves positive changes above 100%', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={50} metric={{ percentageChange: 400, trend:'up' }}/>)
    expect(screen.getByText('+400,0%')).toBeInTheDocument()
  })
  it('shows unknown comparisons without a positive trend', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={3} comparisonLabel='vs. día anterior' metric={{ percentageChange:null, trend:'up' }}/>)
    expect(screen.getByText('Sin datos del período anterior')).toBeInTheDocument()
  })
  it('distingue un periodo anterior con valor cero y una variación del 0 %', () => {
    const { rerender } = render(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' comparisonLabel='vs. día anterior' value={2} metric={{ previousValue: 0, percentageChange: null }} />)
    expect(screen.getByText('Período anterior: 0')).toBeInTheDocument()
    expect(screen.queryByText('Sin datos del período anterior')).not.toBeInTheDocument()
    rerender(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' comparisonLabel='vs. día anterior' value={0} metric={{ previousValue: 0, percentageChange: 0 }} />)
    expect(screen.getByText('0,0%')).toBeInTheDocument()
    expect(screen.getByText('vs. día anterior')).toBeInTheDocument()
  })
  it('muestra un cero real en la serie y distingue la tendencia sin datos', () => {
    const { rerender } = render(<DashboardMetricCard featured label='Ventas' iconName='IconDollar' value={0} sparkline={[0, 0, 0]} />)
    const chart = screen.getByRole('img', { name: 'Tendencia de Ventas' })
    expect(chart.querySelector('path[stroke-width="2"]')).toBeTruthy()
    expect(chart.querySelector('path[fill^="url("]')).toBeNull()
    rerender(<DashboardMetricCard featured label='Ventas' iconName='IconDollar' value={null} sparkline={[]} />)
    expect(screen.getByText('Sin datos de tendencia')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Tendencia de Ventas' })).not.toBeInTheDocument()
  })
  it('does not display nonexistent series', () => {
    render(<DashboardMetricCard label='Productos' iconName='IconInventory' value={1}/>)
    expect(screen.queryByRole('img', { name:'Tendencia de Productos' })).not.toBeInTheDocument()
  })
  it('distinguishes missing value from zero', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={undefined}/>)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
  it('shows gross and refunds behind the net value', () => {
    render(<DashboardMetricCard label='Ingreso neto' iconName='IconDollar' isCurrency value={10000}
      breakdown={[{ label: 'Ventas brutas', value: 50000 }, { label: 'Devoluciones', value: 40000, negative: true }]}/>)
    expect(screen.getByText('Ventas brutas')).toBeTruthy()
    expect(screen.getByText('Devoluciones').closest('dt')?.nextElementSibling?.textContent).toMatch(/^−\$ 40\.000,00$/)
  })
  it('omits the breakdown when none is given', () => {
    const { container } = render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={3}/>)
    expect(container.querySelector('dl')).toBeNull()
  })
  it('explains the figure in an accessible tooltip', () => {
    render(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' value={1} hint='No incluye ventas devueltas por completo.'/>)
    const tooltip = screen.getByRole('tooltip', { hidden: true })
    expect(tooltip.textContent).toBe('No incluye ventas devueltas por completo.')
    expect(screen.getByRole('button', { name: 'Qué significa Ventas efectivas' }).getAttribute('aria-describedby')).toBe(tooltip.id)
  })
  it('formats count and money figures of the breakdown separately', () => {
    render(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' value={1}
      breakdown={[{ label: 'Ventas originales', value: 2 }, { label: 'Ticket promedio', value: 2000, currency: true }]}/>)
    expect(screen.getByText('Ventas originales').closest('dt')?.nextElementSibling?.textContent).toBe('2')
    expect(screen.getByText('Ticket promedio').closest('dt')?.nextElementSibling?.textContent).toMatch(/^\$ 2\.000,00$/)
  })
})
