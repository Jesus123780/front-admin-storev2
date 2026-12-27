import {
 fireEvent, render, screen 
} from '@testing-library/react'
import { useGetSalesAmountToday, useSalesTrend } from 'npm-pkg-hook'

import { useAccess } from '@/context/AccessContext'

import { ProfitDayCard } from './main.profitDayCard'
import { SalesDay } from './main.salesDay'

jest.mock('npm-pkg-hook', () => ({ useGetSalesAmountToday: jest.fn(), useSalesTrend: jest.fn() }))
jest.mock('@/context/AccessContext', () => ({ useAccess: jest.fn() }))

const refetch = jest.fn()
const answer = (trend: unknown, state = {}) =>
    { (useSalesTrend as jest.Mock).mockReturnValue([trend, { loading: false, error: undefined, refetch, ...state }]) }
const allow = (...views: string[]) =>
    { (useAccess as jest.Mock).mockReturnValue({ can: (view: string, action: string) => action === 'read' && views.includes(view), canOperation: (name: string) => name === 'openInventoryValuation' }) }

/** Alturas del trazo (sin el área): una curva plana deja una sola. */
const lineHeights = (chart: HTMLElement) => {
    const line = chart.querySelector('path[fill="none"]')?.getAttribute('d') ?? ''
    return new Set(Array.from(line.matchAll(/,(-?[\d.]+)/g), match => match[1]))
}

const trendOf = (profit: number | null, unknownCostUnits = 0) => ({
    points: [0, profit].map((value, index) => ({ revenue: [80, 120][index], orders: 1, refundCount: 0, status: 'closed', metrics: [{ id: 'gross_profit', value }] })),
    previousPoints: [],
    metrics: [
        { id: 'gross_profit', value: profit },
        { id: 'gross_margin', value: profit === null ? null : 25 },
        { id: 'revenue_ex_tax', value: 200 },
        { id: 'net_cogs', value: profit === null ? null : 200 - profit }
    ],
    coverage: { soldUnits: 5, unknownCostUnits }
})

beforeEach(() => {
    jest.clearAllMocks()
    ;(useGetSalesAmountToday as jest.Mock).mockReturnValue([{ total: 238 }, { loading: false }])
    allow('finance', 'dashboard')
    answer(trendOf(50))
})

it('muestra la ganancia y su mini gráfica al lado de las ventas del día', () => {
    render(<SalesDay />)
    expect(screen.getByText('Ventas del día:')).toBeInTheDocument()
    expect(screen.getByText(/Ganancia del día/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ganancia acumulada de hoy por hora' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Ventas acumuladas/ })).toBeNull()
    expect(screen.getByText('Margen 25 %')).toBeInTheDocument()
    expect(screen.getByText('$ 50,00')).toBeInTheDocument()
    expect(useSalesTrend).toHaveBeenCalledWith({ preset: 'day' }, { granularity: 'hour', metrics: ['gross_profit', 'gross_margin', 'revenue_ex_tax', 'net_cogs', 'purchase_cost_adjustments', 'delivery_income', 'courier_cost', 'couriers_without_cost'] })
})

it.each([['orders'], ['finance'], ['dashboard']])('solo con permiso de %s no consulta la ganancia y las ventas siguen igual', view => {
    allow(view)
    render(<><SalesDay /><ProfitDayCard /></>)
    expect(screen.getByText('Ventas del día:')).toBeInTheDocument()
    expect(screen.queryByText(/Ganancia/)).toBeNull()
    expect(useSalesTrend).not.toHaveBeenCalled()
})

it('sin costo conocido muestra un guion y el motivo, nunca cero', () => {
    answer(trendOf(null, 2))
    render(<SalesDay />)
    expect(screen.getByLabelText('Sin calcular')).toHaveTextContent('—')
    expect(screen.getByText('2 de 5 unidades vendidas (o insumos) sin costo registrado.')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Ganancia acumulada/ })).toBeNull()
    expect(lineHeights(screen.getByRole('img', { name: 'Ventas acumuladas de hoy por hora' })).size).toBeGreaterThan(1)
})

it('con la ganancia del día conocida y una hora sin costo muestra la cifra y la gráfica de ventas', () => {
    const trend = trendOf(50)
    trend.points[0].metrics[0].value = null
    answer(trend)
    render(<SalesDay />)
    expect(screen.getByText('$ 50,00')).toBeInTheDocument()
    expect(screen.queryByLabelText('Sin calcular')).toBeNull()
    expect(lineHeights(screen.getByRole('img', { name: 'Ventas acumuladas de hoy por hora' })).size).toBeGreaterThan(1)
    expect(screen.queryByRole('img', { name: /Ganancia acumulada/ })).toBeNull()
})

it.each([[-100, true], [0, false], [238, false]])('con ventas netas de %s la curva de ventas en rojo es %s', (total, negative) => {
    (useGetSalesAmountToday as jest.Mock).mockReturnValue([{ total }, { loading: false }])
    answer(trendOf(null, 2))
    render(<SalesDay />)
    expect(Boolean(screen.getByRole('img', { name: /Ventas acumuladas/ }).closest('[data-negative]'))).toBe(negative)
})

it('si la consulta falla deja reintentar sin tumbar las ventas', () => {
    answer(undefined, { error: new Error('red') })
    render(<SalesDay />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Ventas del día:')).toBeInTheDocument()
})

it('dice cuánto de la ganancia es domicilio, en la tarjeta y en el módulo', () => {
    const trend = trendOf(50)
    trend.metrics.push({ id: 'delivery_income', value: 40 })
    answer(trend)
    render(<><SalesDay /><ProfitDayCard /></>)
    expect(screen.getByText(/^Incluye \$ 40,00 de domicilio · Margen 25 %/)).toBeInTheDocument()
    expect(screen.getByText('Domicilios de tu negocio')).toBeInTheDocument()
})

it('avisa lo que cuesta el mensajero y los domicilios sin ese dato, sin cambiar la ganancia', () => {
    const trend = trendOf(50)
    trend.metrics.push({ id: 'courier_cost', value: 30 }, { id: 'couriers_without_cost', value: 2 })
    answer(trend)
    render(<><SalesDay /><ProfitDayCard /></>)
    expect(screen.getAllByText(/No resta el mensajero: \$ 30,00, va en gastos · 2 domicilios externos sin indicar cuánto cuesta el mensajero/)).toHaveLength(2)
})

it('el costo recuperado por una devolución suma en el desglose, no resta', () => {
    const { rerender } = render(<ProfitDayCard />)
    const cost = () => screen.getByText('Costo de lo vendido').closest('div')?.textContent
    const withCost = (value: number) => {
        const trend = trendOf(50)
        trend.metrics = [...trend.metrics.filter((metric: { id: string }) => metric.id !== 'net_cogs'), { id: 'net_cogs', value }]
        answer(trend)
        rerender(<ProfitDayCard />)
    }
    withCost(60)
    expect(cost()).toMatch(/−.*60,00/)
    withCost(-60)
    expect(cost()).toMatch(/60,00/)
    expect(cost()).not.toContain('−')
})

it('muestra aparte el ajuste por precio del proveedor solo cuando lo hubo', () => {
    const { rerender } = render(<ProfitDayCard />)
    expect(screen.queryByText('Ajuste por precio del proveedor')).toBeNull()
    const trend = trendOf(50)
    trend.metrics.push({ id: 'purchase_cost_adjustments', value: 12 })
    answer(trend)
    rerender(<ProfitDayCard />)
    expect(screen.getByText('Ajuste por precio del proveedor')).toBeInTheDocument()
    expect(screen.getByText(/−.*12,00/)).toBeInTheDocument()
})

it('el módulo explica de dónde sale la ganancia y lleva a registrar costos cuando faltan', () => {
    const { rerender } = render(<ProfitDayCard />)
    expect(screen.getByText('Ventas sin impuestos')).toBeInTheDocument()
    expect(screen.getByText('Costo de lo vendido')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
    answer(trendOf(null, 2))
    rerender(<ProfitDayCard />)
    expect(screen.getByRole('link', { name: /Registrar costos/ })).toHaveAttribute('href', '/purchases/valuation')
})
