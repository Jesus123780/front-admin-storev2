import { fireEvent, render, screen } from '@testing-library/react'
import type { SaleCancellationView, SaleRefundView } from 'npm-pkg-hook'

import { CancellationSummary } from '../cancellations/CancellationSummary'
import { RefundHistory } from './RefundHistory'
import { RefundResultPanel } from './RefundResultPanel'

jest.mock('npm-pkg-hook', () => ({
  electronicRefundMinor: jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds').electronicRefundMinor,
  refundErrorCode: () => null, getRefundFailure: () => null,
  getDateFormatter: () => ({ formatDateTime: (value: string | null) => value ?? '—' })
}))

const refund = (change: Partial<SaleRefundView> = {}): SaleRefundView => ({
  id: 'r1', status: 'PENDING_EXTERNAL', amountMinor: '8500000', cashSessionId: 's1', reason: 'Cliente', requestedBy: 'ana', requestedAt: '2026-12-29T12:00:00Z',
  legs: [{ paymentKind: 'CASH', amountMinor: '3000000' }, { paymentKind: 'DIGITAL_WALLET', amountMinor: '5500000' }], ...change
} as SaleRefundView)
const text = (): string => (document.body.textContent ?? '').replace(/\s/g, ' ')

describe('devolución de una venta pagada con dos medios', () => {
  const history = (item: SaleRefundView) => render(<RefundHistory refunds={[item]} canConfirm actorId='beto' canCancel disabled={false} confirmExternal={jest.fn()} cancel={jest.fn()} onError={jest.fn()} onDone={jest.fn()} />)

  it('pendiente: dice cuánto va por cada medio y que el efectivo sale al confirmar', () => {
    history(refund())
    expect(text()).toMatch(/Devuelve.*55\.000.*medio electrónico.*30\.000.*efectivo todavía no se entregan/)
    expect(text()).not.toContain('el dinero no sale de la caja')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
    expect(text()).toMatch(/Comprueba.*55\.000.*entrega.*30\.000.*efectivo ahora/)
  })

  it('con un solo medio externo el efectivo no participa', () => {
    history(refund({ cashSessionId: null, legs: [] }))
    expect(text()).toContain('el dinero no sale de la caja')
  })

  it('el resultado no afirma que la caja ya entregó', () => {
    const view = render(<RefundResultPanel result={{ refund: refund(), cashName: 'Caja 1' }} onShowHistory={jest.fn()} onDismiss={jest.fn()} />)
    expect(text()).toContain('Efectivo y proveedor externo')
    expect(text()).toContain('Caja que entrega al confirmar')
    expect(text()).not.toContain('Caja que entregó')
    view.rerender(<RefundResultPanel result={{ refund: refund({ status: 'COMPLETED' }), cashName: 'Caja 1' }} onShowHistory={jest.fn()} onDismiss={jest.fn()} />)
    expect(text()).toContain('Caja que entregó')
  })

  it('la cancelación separa los importes y exige el abono del proveedor', () => {
    const view = { canRequest: true, latestCancellationRefund: null, operationPhase: null, verified: true, kardexVerified: null, cashVerified: null, providerVerified: false, charges: null, remainingTaxes: [], confirmedTaxes: [] } as unknown as SaleCancellationView
    render(<CancellationSummary view={view} cash quote={{ amountMinor: '8500000', cashMinor: '3000000', electronicMinor: '5500000' }} cashOption={null} remainingMinor='8500000' detailsOpen onToggleDetails={jest.fn()} />)
    expect(text()).toMatch(/30\.000.*en efectivo y.*55\.000.*por el medio electrónico/)
    expect(screen.getByText('Abono confirmado por el proveedor').closest('div')).toHaveTextContent('Pendiente')
  })
})
