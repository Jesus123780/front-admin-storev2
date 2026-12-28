import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import type { OrderDetailsState, OrderRecord } from '@/container/orders/types'

import { useModalLayer } from '../../../create/modalLayers'
import { ModalOrder } from './index'

const sheet = jest.fn()
jest.mock('pkg-components', () => ({
  LateralModal: ({ children, style }: { children: React.ReactNode, style: React.CSSProperties }) => <div data-testid="panel" style={{ zIndex: style.zIndex }}>{children}</div>
}))
jest.mock('@/container/orders/notifications', () => ({ OrderNoticesSection: () => null }))
jest.mock('@/container/orders/view/components/ViewOrder', () => ({ __esModule: true, default: () => null }))
jest.mock('../OrderHistorySheet', () => ({ OrderHistorySheet: (value: unknown) => { sheet(value); return null } }))

const order = { pCodeRef: 'A1' } as unknown as OrderRecord
const state = (o: OrderRecord | null, open = true): OrderDetailsState => ({ open, code: 'A1', loading: o === null, error: null, order: o })
const noop = () => undefined
const props = { columns: [], onClose: noop, onRetry: noop, onPrint: noop, onPdf: noop }
const opened = () => (sheet.mock.lastCall as [{ open: boolean }])[0].open

describe('ModalOrder · historial', () => {
  it('sube solo al pedirlo, cuando el pedido ya cargó y el detalle sigue abierto', () => {
    const view = render(<ModalOrder {...props} state={state(order)} />)
    expect(opened()).toBe(false)
    view.rerender(<ModalOrder {...props} state={state(null)} historyOpen />)
    expect(opened()).toBe(false)
    view.rerender(<ModalOrder {...props} state={state(order)} historyOpen />)
    expect(opened()).toBe(true)
    view.rerender(<ModalOrder {...props} state={state(order, false)} historyOpen />)
    expect(opened()).toBe(false)
  })

  it('«Historial» lo abre y el panel avisa al cerrarse', () => {
    const change = jest.fn()
    render(<ModalOrder {...props} state={state(order)} onHistoryOpenChange={change} />)
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }));
    (sheet.mock.lastCall as [{ onClose: () => void }])[0].onClose()
    expect(change.mock.calls).toEqual([[true], [false]])
  })

  it('lo que se abre desde el detalle queda por encima de él', () => {
    const Dialog = ({ show }: { show: boolean }) => <i data-testid="dialog" style={{ zIndex: useModalLayer(show) }} />
    const tree = (show: boolean) => <><Dialog show={show} /><ModalOrder {...props} state={state(order)} /></>
    const view = render(tree(false))
    view.rerender(tree(true))
    expect(Number(screen.getByTestId('dialog').style.zIndex)).toBeGreaterThan(Number(screen.getByTestId('panel').style.zIndex))
    expect(Number(screen.getByTestId('panel').style.zIndex)).toBeGreaterThan(999_999_999)
  })
})

describe('ModalOrder · situación financiera', () => {
  const settlement = { state: 'FULLY_REFUNDED', refundPending: false, originalMinor: '100', confirmedRefundMinor: '100', pendingRefundMinor: '0', netMinor: '0' }
  const refunded = (boardColumnId?: string) => ({ ...order, settlement, boardColumnId }) as unknown as OrderRecord
  it.each<[string, string | undefined, string | null, string]>([
    ['el detalle no trae columna: vale la del tablero', undefined, 'CORRECTED', 'Corregida'],
    ['el detalle ya la da por corregida y el tablero sigue atrasado', 'CORRECTED', 'REFUNDED', 'Corregida'],
    ['devuelta de verdad', 'REFUNDED', 'REFUNDED', 'Devuelta totalmente']
  ])('%s', (_label, fresh, columnId, expected) => {
    render(<ModalOrder {...props} columnId={columnId} state={state(refunded(fresh))} />)
    expect(screen.getByText(expected)).toBeInTheDocument()
  })
})
