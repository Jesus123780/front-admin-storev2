import {
 fireEvent, render, screen, within 
} from '@testing-library/react'

import { InvoiceKpis } from './InvoiceKpis'

const basePeriod = {
  total: '0.00', purchases: '0.00', credits: '0.00', loading: false, available: true,
  range: { from: '2026-12-01', to: '2026-12-19' }, supplierFiltered: false, comparison: null
}
const summary = (overrides = {}) => ({
  asOf: '2026-12-19', dueSoonDays: 7, openBalance: '0.00', openCount: 0, overdueBalance: '0.00', overdueCount: 0, dueSoonBalance: '0.00', dueSoonCount: 0, ...overrides
})
const renderKpis = (props: Partial<React.ComponentProps<typeof InvoiceKpis>> = {}) => {
  const onView = jest.fn()
  const onShowTrend = jest.fn()
  render(<InvoiceKpis onShowTrend={onShowTrend} onView={onView} period={basePeriod} summary={summary()} summaryError={null} summaryLoading={false} view='ALL' {...props} />)
  return { onView, onShowTrend }
}
const card = (name: string) => screen.getByRole('article', { name })

describe('InvoiceKpis', () => {
  it('sin movimientos: grupos con alcance declarado y alertas en neutro', () => {
    renderKpis()
    const period = screen.getByRole('region', { name: 'Movimientos del periodo' })
    expect(within(period).getByText(/cambia con el filtro de fechas/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Saldos a hoy' })).toHaveTextContent('no depende del periodo')
    expect(card('Compras netas')).toHaveTextContent('Sin facturas ni notas crédito en el periodo')
    expect(card('Vencido')).toHaveAttribute('data-tone', 'neutral')
    expect(card('Vence en 7 días')).toHaveAttribute('data-tone', 'neutral')
    expect(within(card('Total por pagar')).queryByRole('button', { name: /Ver facturas por pagar/ })).toBeNull()
    expect(within(card('Vencido')).queryByRole('button', { name: /^Ver/ })).toBeNull()
    expect(within(card('Facturas registradas')).queryByRole('button', { name: 'Ver facturas' })).toBeNull()
    expect(screen.queryByRole('img', { name: /Composición del total/ })).toBeNull()
  })

  it('con compras: notas crédito restan y los accesos llevan a la tendencia y al listado', () => {
    const { onShowTrend, onView } = renderKpis({ period: { ...basePeriod, total: '950.00', purchases: '1000.00', credits: '50.00', comparison: { direction: 'up', label: '+12 % vs. 12 nov – 30 nov' } } })
    expect(card('Notas crédito')).toHaveTextContent('−')
    expect(card('Compras netas')).toHaveTextContent('+12 % vs. 12 nov – 30 nov')
    fireEvent.click(within(card('Compras netas')).getByRole('button', { name: 'Ver tendencia' }))
    fireEvent.click(within(card('Notas crédito')).getByRole('button', { name: 'Ver en la tendencia' }))
    expect(onShowTrend).toHaveBeenCalledTimes(2)
    fireEvent.click(within(card('Facturas registradas')).getByRole('button', { name: 'Ver facturas' }))
    expect(onView).toHaveBeenCalledWith('ALL')
  })

  it('obligaciones pendientes: por pagar filtra y próximos se marca en advertencia', () => {
    const { onView } = renderKpis({ summary: summary({ openBalance: '500.00', openCount: 2, dueSoonBalance: '200.00', dueSoonCount: 1 }) })
    fireEvent.click(within(card('Total por pagar')).getByRole('button', { name: 'Ver facturas por pagar' }))
    expect(onView).toHaveBeenCalledWith('OPEN')
    expect(card('Vence en 7 días')).toHaveAttribute('data-tone', 'warning')
    fireEvent.click(within(card('Vence en 7 días')).getByRole('button', { name: 'Ver 1 factura' }))
    expect(onView).toHaveBeenLastCalledWith('DUE_SOON')
    expect(screen.getByRole('img', { name: /Composición del total por pagar/ })).toBeInTheDocument()
  })

  it('facturas vencidas: tono de peligro, filtro activo marcado y reversible', () => {
    const { onView } = renderKpis({ view: 'OVERDUE', summary: summary({ openBalance: '900.00', openCount: 3, overdueBalance: '400.00', overdueCount: 2 }) })
    expect(card('Vencido')).toHaveAttribute('data-tone', 'danger')
    const clear = within(card('Vencido')).getByRole('button', { name: 'Quitar filtro' })
    expect(clear).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(clear)
    expect(onView).toHaveBeenCalledWith('ALL')
  })

  it('sin permiso de tendencia oculta el periodo; un error de saldos se anuncia', () => {
    renderKpis({ period: { ...basePeriod, available: false }, onShowTrend: null, summaryError: 'Sin conexión' })
    expect(screen.queryByRole('region', { name: 'Movimientos del periodo' })).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión')
  })
})
