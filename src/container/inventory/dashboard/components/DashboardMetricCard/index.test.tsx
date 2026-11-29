import { render, screen } from '@testing-library/react'
import React from 'react'
import { DashboardMetricCard } from './index'

jest.mock('npm-pkg-hook', () => ({ numberFormat: (value: number) => new Intl.NumberFormat('es-CO').format(value) }))

describe('DashboardMetricCard', () => {
  it('renders currency and label', () => {
    render(<DashboardMetricCard label='Ingresos' iconName='IconDollar' isCurrency value={15000}/>)
    expect(screen.getByText('$')).toBeInTheDocument()
    expect(screen.getByText('Ingresos')).toBeInTheDocument()
  })
  it('preserves positive changes above 100%', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={50} metric={{percentageChange: 400, trend:'up'}}/>)
    expect(screen.getByText('+400.0%')).toBeInTheDocument()
  })
  it('shows unknown comparisons without a positive trend', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={3} comparisonLabel='vs. día anterior' metric={{percentageChange:null, trend:'up'}}/>)
    expect(screen.getByText('Sin datos')).toBeInTheDocument()
  })
  it('does not display nonexistent series', () => {
    render(<DashboardMetricCard label='Productos' iconName='IconInventory' value={1}/>)
    expect(screen.queryByRole('img', {name:'Tendencia de Productos'})).not.toBeInTheDocument()
  })
  it('distinguishes missing value from zero', () => {
    render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={undefined}/>)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
  it('shows gross and refunds behind the net value', () => {
    render(<DashboardMetricCard label='Ingreso neto' iconName='IconDollar' isCurrency value={10000}
      breakdown={[{ label: 'Ventas brutas', value: 50000 }, { label: 'Devoluciones', value: 40000, negative: true }]}/>)
    expect(screen.getByText('Ventas brutas')).toBeTruthy()
    expect(screen.getByText('Devoluciones').nextElementSibling?.textContent).toMatch(/^−\$ 40\.000$/)
  })
  it('omits the breakdown when none is given', () => {
    const { container } = render(<DashboardMetricCard label='Pedidos' iconName='IconShopping' value={3}/>)
    expect(container.querySelector('dl')).toBeNull()
  })
  it('explains the figure in an accessible tooltip', () => {
    render(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' value={1} hint='No incluye ventas devueltas por completo.'/>)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent).toBe('No incluye ventas devueltas por completo.')
    expect(screen.getByRole('button', { name: 'Qué significa Ventas efectivas' }).getAttribute('aria-describedby')).toBe(tooltip.id)
  })
  it('formats count and money figures of the breakdown separately', () => {
    render(<DashboardMetricCard label='Ventas efectivas' iconName='IconShopping' value={1}
      breakdown={[{ label: 'Ventas originales', value: 2 }, { label: 'Ticket promedio', value: 2000, currency: true }]}/>)
    expect(screen.getByText('Ventas originales').nextElementSibling?.textContent).toBe('2')
    expect(screen.getByText('Ticket promedio').nextElementSibling?.textContent).toMatch(/^\$ 2[.,]000$/)
  })
})
