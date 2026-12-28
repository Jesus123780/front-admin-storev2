import {
 fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import type { RefundOrderSummaryView } from '../OrderRefundView'
import { RefundStatus } from '.'

jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  Icon: () => null,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>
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

const moneyBar = () => screen.getByRole('progressbar', { name: /importe de mercancía reembolsado/ })
// Primer botón = cabecera del plegable.
const head = () => screen.getAllByRole('button')[0]
const unitsBar = () => screen.getByRole('progressbar', { name: /unidades devueltas/ })

describe('estado de devolución en el detalle del pedido', () => {
  it('sin resumen o sin devoluciones: no muestra nada', () => {
    const { container, rerender } = render(<RefundStatus defaultOpen summary={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RefundStatus defaultOpen summary={summary({ commercialStatus: 'NOT_REFUNDED' })} />)
    expect(container).toBeEmptyDOMElement()
  })

  it.each([
    ['FULLY_REFUNDED', 'Reembolso total de la mercancía'],
    ['PARTIALLY_REFUNDED', 'Reembolso parcial de la mercancía'],
    ['REFUND_PENDING', 'Reembolso pendiente de confirmación'],
    ['REVIEW_REQUIRED', 'Reembolso en revisión']
  ] as const)('%s: título propio sin repetir la etiqueta de estado del encabezado', (state, title) => {
    render(<RefundStatus defaultOpen summary={summary({ commercialStatus: state })} />)
    expect(screen.getByRole('region', { name: title })).toBeInTheDocument()
    expect(screen.queryByText(/Devolución total|Devolución parcial|Original:/)).toBeNull()
  })

  it('venta corregida: explica la corrección y no habla de reembolso', () => {
    render(<RefundStatus defaultOpen summary={summary({ commercialStatus: 'FULLY_REFUNDED' })} replacedBy='T-1-V2' />)
    expect(screen.getByRole('region', { name: 'Venta corregida en T-1-V2' })).toBeInTheDocument()
    expect(screen.getByText(/cuenta una sola vez/)).toBeInTheDocument()
    expect(screen.getByText('Revertido por la corrección')).toBeInTheDocument()
    expect(screen.getByText('El valor vigente está en T-1-V2')).toBeInTheDocument()
    expect(screen.queryByText(/Reembolso (total|confirmado)|Unidades devueltas|devoluciones confirmadas/)).toBeNull()
  })

  it('corregida sin conocer aún la venta real: mismos rótulos, sin nombre ni «null»', () => {
    render(<RefundStatus defaultOpen summary={summary({ commercialStatus: 'FULLY_REFUNDED' })} corrected replacedBy={null} />)
    expect(screen.getByRole('region', { name: 'Venta corregida' })).toHaveTextContent('El valor vigente está en la venta real')
    expect(screen.getByText('Revertido por la corrección')).toBeInTheDocument()
    expect(screen.queryByText(/null|Reembolso (total|confirmado)|Unidades devueltas/)).toBeNull()
  })

  it('una devolución en revisión no se oculta tras la corrección', () => {
    render(<RefundStatus defaultOpen summary={summary({ commercialStatus: 'REVIEW_REQUIRED' })} replacedBy='T-1-V2' />)
    expect(screen.getByRole('region', { name: 'Reembolso en revisión' })).toBeInTheDocument()
  })

  it('métricas visibles: venta original, reembolso, unidades y neto de mercancía', () => {
    render(<RefundStatus defaultOpen summary={summary()} />)
    for (const label of ['Venta original', 'Reembolso confirmado', 'Unidades devueltas', 'Neto de mercancía']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('/ 2')).toBeInTheDocument()
    expect(screen.getByText('Pagos conciliados')).toBeInTheDocument()
    expect(screen.getByText('Reposición conciliada')).toBeInTheDocument()
  })

  it('el porcentaje de dinero y el de unidades se muestran por separado (pueden diferir)', () => {
    render(<RefundStatus defaultOpen summary={summary({
      confirmedRefundMinor: '1800000', effectiveMerchandiseMinor: '5400000',
      lines: [line({ soldQuantity: 4, returnedQuantity: 2 }) as never]
    })} />)
    expect(moneyBar()).toHaveAttribute('aria-valuenow', '25')
    expect(unitsBar()).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByText('25% del importe')).toBeInTheDocument()
    expect(screen.getByText('50% de las unidades')).toBeInTheDocument()
  })

  it('reembolso mayor que la venta o importes inválidos: sin barra de dinero (no inventa porcentajes)', () => {
    const { rerender } = render(<RefundStatus defaultOpen summary={summary({ confirmedRefundMinor: '9000000' })} />)
    expect(screen.queryByRole('progressbar', { name: /importe/ })).toBeNull()
    rerender(<RefundStatus defaultOpen summary={summary({ originalMerchandiseMinor: '0' })} />)
    expect(screen.queryByRole('progressbar', { name: /importe/ })).toBeNull()
    rerender(<RefundStatus defaultOpen summary={summary({ confirmedRefundMinor: '12.5' })} />)
    expect(screen.queryByRole('progressbar', { name: /importe/ })).toBeNull()
  })

  it('devolución pendiente: avisa que no se descontó del neto', () => {
    render(<RefundStatus defaultOpen summary={summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })} />)
    const notice = screen.getByText((_, el) => el?.tagName === 'SPAN' && /^Hay .+ pendiente de confirmación/.test(el.textContent ?? ''))
    expect(notice).toHaveTextContent('No se ha descontado del neto.')
    expect(notice.querySelector('strong')?.textContent).toMatch(/5\.000/)
  })

  it('evidencias sin conciliar: quedan visibles y cuentan como pendientes de revisar', () => {
    render(<RefundStatus defaultOpen summary={summary({ verified: false, kardexVerified: false })} />)
    expect(screen.getByText('Revisar evidencia de pagos')).toBeInTheDocument()
    expect(screen.getByText('Revisar movimientos de stock')).toBeInTheDocument()
    expect(screen.getByText('2 validaciones por revisar')).toBeInTheDocument()
  })

  it('sin reintegro esperado (mercancía sin stock gestionado): kardex conciliado sin reposición', () => {
    render(<RefundStatus defaultOpen summary={summary({ lines: [line({ expectedRestockedQuantity: 0, restockedQuantity: 0 }) as never] })} />)
    expect(screen.getByText('Sin reposición requerida')).toBeInTheDocument()
  })

  it('el detalle técnico (RESTOCK/kardex) se despliega bajo demanda', () => {
    render(<RefundStatus defaultOpen summary={summary()} />)
    const toggle = screen.getByRole('button', { name: /Ver detalle/ })
    const details = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(details).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(details).toHaveAttribute('aria-hidden', 'false')
    expect(details).toHaveTextContent(/movimientos RESTOCK se comprueban contra el kardex/)
  })

  it('cada métrica y verificación explica su significado (ayuda accesible)', () => {
    render(<RefundStatus defaultOpen summary={summary({ verified: false })} />)
    expect(screen.getByRole('img', { name: /No incluye propina ni domicilio/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /un reembolso pendiente no se descuenta/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /No es el total cobrado ni el saldo pendiente/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Hay diferencias entre los reembolsos/ })).toBeInTheDocument()
  })

  it('plegable: cerrada si está finalizada y verificada; abierta si requiere atención', () => {
    const { unmount } = render(<RefundStatus summary={summary()} />)
    const toggle = screen.getByRole('button', { name: /Reembolso parcial de la mercancía/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    unmount()
    render(<RefundStatus summary={summary({ commercialStatus: 'REVIEW_REQUIRED' })} />)
    expect(screen.getByRole('button', { name: /Reembolso en revisión/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it.each([
    ['devolución pendiente', { commercialStatus: 'REFUND_PENDING' as const }],
    ['evidencias sin conciliar', { verified: false }],
    ['kardex sin conciliar', { kardexVerified: false }],
    ['importe pendiente de confirmar', { pendingRefundMinor: '500000' }]
  ])('sin defaultOpen: %s abre el resumen', (_, over) => {
    render(<RefundStatus summary={summary(over)} />)
    expect(head()).toHaveAttribute('aria-expanded', 'true')
  })

  it('pasa a requerir atención tras un refetch: se abre', () => {
    const { rerender } = render(<RefundStatus summary={summary({ commercialStatus: 'NOT_REFUNDED' })} />)
    rerender(<RefundStatus summary={summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })} />)
    expect(head()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('status')).toBeTruthy()
  })

  it('de finalizada y verificada a pendiente: se abre aunque montó plegada', () => {
    const { rerender } = render(<RefundStatus summary={summary()} />)
    const toggle = head()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const pendingSummary = summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })
    rerender(<RefundStatus summary={pendingSummary} />)
    expect(head()).toHaveAttribute('aria-expanded', 'true')
    // Tras la transición, el usuario la pliega: otro refetch aún pendiente no la reabre.
    fireEvent.click(head())
    rerender(<RefundStatus summary={{ ...pendingSummary }} />)
    expect(head()).toHaveAttribute('aria-expanded', 'false')
  })

  it('el cierre manual se respeta en re-renders sin transición', () => {
    const pendingSummary = summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })
    const { rerender } = render(<RefundStatus summary={pendingSummary} />)
    const toggle = head()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    rerender(<RefundStatus summary={{ ...pendingSummary }} />)
    expect(head()).toHaveAttribute('aria-expanded', 'false')
  })

  it('defaultOpen={false} se respeta al montar; una nueva transición a atención abre', () => {
    const pendingSummary = summary({ commercialStatus: 'REFUND_PENDING', pendingRefundMinor: '500000' })
    const { rerender } = render(<RefundStatus defaultOpen={false} summary={pendingSummary} />)
    expect(head()).toHaveAttribute('aria-expanded', 'false')
    rerender(<RefundStatus defaultOpen={false} summary={summary()} />)
    rerender(<RefundStatus defaultOpen={false} summary={pendingSummary} />)
    expect(head()).toHaveAttribute('aria-expanded', 'true')
  })
})
