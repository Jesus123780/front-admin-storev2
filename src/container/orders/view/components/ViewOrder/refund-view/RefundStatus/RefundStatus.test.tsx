import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import type { RefundOrderSummaryView } from '../OrderRefundView'
import { RefundStatus } from '.'

jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  Icon: () => null,
  Tag: ({ label }: { label: string }) => <span>{label}</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  // Plegable real de pkg-components: se prueba la interacción, no un doble.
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

describe('estado de devolución en el detalle del pedido', () => {
  it('sin resumen o sin devoluciones: no muestra nada', () => {
    const { container, rerender } = render(<RefundStatus summary={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RefundStatus summary={summary({ commercialStatus: 'NOT_REFUNDED' })} />)
    expect(container).toBeEmptyDOMElement()
  })

  it.each([
    ['FULLY_REFUNDED', 'Venta devuelta totalmente', 'Devolución total'],
    ['PARTIALLY_REFUNDED', 'Venta devuelta parcialmente', 'Devolución parcial'],
    ['REFUND_PENDING', 'Devolución pendiente', 'Pendiente'],
    ['REVIEW_REQUIRED', 'Devolución en revisión', 'Requiere revisión']
  ] as const)('%s: título y etiqueta propios', (state, title, label) => {
    render(<RefundStatus summary={summary({ commercialStatus: state })} originalStatus=' Entregado ' />)
    expect(screen.getByRole('region', { name: title })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(title) })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText('Original: Entregado')).toBeInTheDocument()
  })

  it('parcial: importes exactos, unidades y avance del reembolso', () => {
    render(<RefundStatus summary={summary()} defaultOpen />)
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('/ 2')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByText('Pagos conciliados')).toBeInTheDocument()
    expect(screen.getByText('Reposición conciliada')).toBeInTheDocument()
  })

  it('reembolso mayor que la venta o importes inválidos: sin barra de avance (no inventa porcentajes)', () => {
    const { rerender } = render(<RefundStatus summary={summary({ confirmedRefundMinor: '9000000' })} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    rerender(<RefundStatus summary={summary({ originalMerchandiseMinor: '0' })} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    rerender(<RefundStatus summary={summary({ confirmedRefundMinor: '12.5' })} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('devolución pendiente: avisa que no se descontó del neto', () => {
    render(<RefundStatus summary={summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })} />)
    const notice = screen.getByText((_, el) => el?.tagName === 'SPAN' && /^Hay .+ pendiente de confirmación/.test(el.textContent ?? ''))
    expect(notice).toHaveTextContent('No se ha descontado del neto.')
    expect(notice.querySelector('strong')?.textContent).toMatch(/5\.000/)
  })

  it('evidencias sin conciliar: pide revisar pagos y kardex', () => {
    render(<RefundStatus summary={summary({ verified: false, kardexVerified: false })} />)
    expect(screen.getByText('Revisar evidencia de pagos')).toBeInTheDocument()
    expect(screen.getByText('Revisar movimientos de stock')).toBeInTheDocument()
  })

  it('sin reintegro esperado (mercancía sin stock gestionado): kardex conciliado sin reposición', () => {
    render(<RefundStatus summary={summary({ lines: [line({ expectedRestockedQuantity: 0, restockedQuantity: 0 }) as never] })} />)
    expect(screen.getByText('Sin reposición requerida')).toBeInTheDocument()
  })

  it('se pliega y despliega; plegada conserva estado y neto en el encabezado', () => {
    render(<RefundStatus summary={summary({ commercialStatus: 'FULLY_REFUNDED', effectiveMerchandiseMinor: '0', confirmedRefundMinor: '7200000' })} />)
    const trigger = screen.getByRole('button', { name: /Venta devuelta totalmente/ })
    // Cerrada al cargar la página: el encabezado ya resume estado y neto.
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveTextContent('Devolución total')
    expect(trigger).toHaveTextContent('Neto de mercancía')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('cada métrica y verificación explica su significado (ayuda accesible)', () => {
    render(<RefundStatus summary={summary({ verified: false })} defaultOpen />)
    expect(screen.getByRole('img', { name: /No incluye propina ni domicilio/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /un reembolso pendiente no se descuenta/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Hay diferencias entre los reembolsos/ })).toBeInTheDocument()
  })

  it('defaultOpen: arranca abierta cuando se pide', () => {
    render(<RefundStatus summary={summary()} defaultOpen />)
    expect(screen.getByRole('button', { name: /Venta devuelta parcialmente/ })).toHaveAttribute('aria-expanded', 'true')
  })
})
