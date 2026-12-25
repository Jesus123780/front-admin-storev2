import { render } from '@testing-library/react'
import React from 'react'

import type { OrderDetailsState, OrderRecord } from '@/container/orders/types'

import { ModalOrder } from './index'

jest.mock('pkg-components', () => ({
  getGlobalStyle: () => '',
  LateralModal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
jest.mock('@/container/orders/notifications', () => ({ OrderNoticesSection: () => null }))
jest.mock('@/container/orders/view/components/ViewOrder', () => ({ __esModule: true, default: () => null }))
jest.mock('../OrderBoardHistory', () => ({ OrderBoardHistory: () => null }))
jest.mock('../../model/orderBoard', () => ({ financeOf: () => ({ label: null, tone: null }) }))

const order = (updatedAt: string) => ({ pCodeRef: 'A1', updatedAt }) as unknown as OrderRecord
const state = (o: OrderRecord | null): OrderDetailsState => ({ open: true, code: 'A1', loading: o === null, error: null, order: o })
const noop = () => undefined
const props = { columns: [], onClose: noop, onRetry: noop, onPrint: noop, onPdf: noop }

describe('ModalOrder · scroll al historial', () => {
  const scroll = jest.fn()
  beforeEach(() => {
    scroll.mockClear()
    Element.prototype.scrollIntoView = scroll
  })

  it('baja al historial solo al pedirlo, no en cada refetch de la orden', () => {
    const view = render(<ModalOrder {...props} state={state(order('1'))} historyOpen={false} />)
    expect(scroll).not.toHaveBeenCalled()
    view.rerender(<ModalOrder {...props} state={state(order('1'))} historyOpen historyRequest={1} />)
    expect(scroll).toHaveBeenCalledTimes(1)
    view.rerender(<ModalOrder {...props} state={state(order('2'))} historyOpen historyRequest={1} />)
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('si se pide antes de que cargue la orden, baja cuando llega (una vez)', () => {
    const view = render(<ModalOrder {...props} state={state(null)} historyOpen historyRequest={1} />)
    expect(scroll).not.toHaveBeenCalled()
    view.rerender(<ModalOrder {...props} state={state(order('1'))} historyOpen historyRequest={1} />)
    expect(scroll).toHaveBeenCalledTimes(1)
    view.rerender(<ModalOrder {...props} state={state(order('2'))} historyOpen historyRequest={1} />)
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('con el historial ya abierto, un nuevo pedido (otra orden) vuelve a bajar', () => {
    const view = render(<ModalOrder {...props} state={state(order('1'))} historyOpen historyRequest={1} />)
    expect(scroll).toHaveBeenCalledTimes(1)
    view.rerender(<ModalOrder {...props} state={state(null)} historyOpen historyRequest={2} />)
    expect(scroll).toHaveBeenCalledTimes(1)
    view.rerender(<ModalOrder {...props} state={state(order('B'))} historyOpen historyRequest={2} />)
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('cerrado no baja aunque cambie el pedido; reabrir baja otra vez', () => {
    const view = render(<ModalOrder {...props} state={state(order('1'))} historyOpen historyRequest={1} />)
    view.rerender(<ModalOrder {...props} state={state(order('1'))} historyOpen={false} historyRequest={1} />)
    view.rerender(<ModalOrder {...props} state={state(order('1'))} historyOpen historyRequest={2} />)
    expect(scroll).toHaveBeenCalledTimes(2)
  })
})
