import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { RefundInventoryDetails, type RefundOrderSummaryView } from './OrderRefundView'

// Options real (plegable de pkg-components); el resto, mínimo.
jest.mock('pkg-components', () => ({
  Icon: () => null,
  Tag: ({ label }: { label: string }) => <span>{label}</span>,
  Options: (props: Record<string, unknown>) => jest.requireActual('pkg-components/stories/molecules/Acordion').Options(props)
}))

const line = (over: Record<string, unknown> = {}) => ({
  shoppingCartId: 'l1', productName: 'Bandeja', soldQuantity: 2, returnedQuantity: 1, reservedQuantity: 0, remainingQuantity: 1,
  expectedRestockedQuantity: 1, restockedQuantity: 1, wasRestocked: true, restockVerified: true, extras: [], ...over
})
const summary = (over: Partial<RefundOrderSummaryView> = {}): RefundOrderSummaryView => ({
  commercialStatus: 'PARTIALLY_REFUNDED', originalMerchandiseMinor: '7200000', confirmedRefundMinor: '3600000',
  pendingRefundMinor: '0', effectiveMerchandiseMinor: '3600000', verified: true, issues: [], kardexVerified: true,
  stockIssues: [], lines: [line() as never], ...over
})

const trigger = () => screen.getByRole('button', { name: /Devoluciones e inventario/ })

describe('Devoluciones e inventario plegable', () => {
  it('conserva el encabezado (título, subtítulo y estado del kardex) y arranca plegada', () => {
    render(<RefundInventoryDetails summary={summary()} />)
    expect(trigger()).toHaveTextContent('Reintegros del producto original y sus complementos, auditados contra el kardex.')
    expect(trigger()).toHaveTextContent('Kardex verificado')
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('region', { name: 'Devoluciones e inventario' })).toBeTruthy()
  })

  it('se despliega y se pliega con el encabezado', () => {
    render(<RefundInventoryDetails summary={summary()} />)
    fireEvent.click(trigger())
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Bandeja')).toBeTruthy()
    fireEvent.click(trigger())
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('kardex con diferencias: abierta desde el inicio para no ocultar la alerta', () => {
    render(<RefundInventoryDetails summary={summary({ kardexVerified: false })} />)
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(trigger()).toHaveTextContent('Revisar kardex')
  })

  it('sin devoluciones no se muestra', () => {
    const { container } = render(<RefundInventoryDetails summary={summary({ commercialStatus: 'NOT_REFUNDED' })} />)
    expect(container.firstChild).toBeNull()
  })
})
