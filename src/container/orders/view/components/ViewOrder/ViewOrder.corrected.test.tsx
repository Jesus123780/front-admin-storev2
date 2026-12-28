import { useQuery } from '@apollo/client'
import { render, screen } from '@testing-library/react'
import React from 'react'

import OrderDetail from '.'

const mockSeen: Record<string, unknown> = {}
const mockCorrected: Record<string, unknown> = {}
// Declaraciones: las simulaciones se evalúan antes que cualquier `const`.
function mockSpy (name: string) { return (props: { replacedBy?: string | null, corrected?: boolean }) => { mockSeen[name] = props.replacedBy; mockCorrected[name] = props.corrected; return null } }
function mockNothing () { return null }

jest.mock('@apollo/client', () => ({ gql: () => null, useQuery: jest.fn() }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('@/container/fiscal/SaleFiscalSection', () => ({ SaleFiscalSection: mockNothing }))
jest.mock('@/container/product/origins/SaleOrigins', () => ({ SaleOrigins: mockNothing }))
jest.mock('./order-header', () => ({ __esModule: true, default: mockSpy('header') }))
jest.mock('./order-quick-actions', () => ({ FINANCIAL_HISTORY_ANCHOR: 'x', OrderQuickActions: mockSpy('actions') }))
jest.mock('./refund-view/RefundStatus', () => ({ RefundStatus: mockSpy('refund') }))
jest.mock('./refund-view/OrderRefundView', () => ({ RefundInventoryDetails: mockSpy('inventory') }))
jest.mock('./refund-view/FinancialHistory', () => ({ FinancialHistory: mockSpy('history') }))
jest.mock('./refund-view/StatusHistory', () => ({ StatusHistory: mockNothing }))
jest.mock('./order-actions', () => ({ OrderActions: mockNothing }))
jest.mock('./order-client-info', () => ({ __esModule: true, default: mockNothing }))
jest.mock('./order-code-display', () => ({ CodeDisplay: mockNothing }))
jest.mock('./order-items', () => ({ __esModule: true, default: mockNothing }))
jest.mock('./order-notes', () => ({ __esModule: true, default: mockNothing }))
jest.mock('./order-payments', () => ({ __esModule: true, default: mockNothing }))
jest.mock('./order-totals', () => ({ __esModule: true, default: mockNothing }))

const order = { pCodeRef: 'T-1', settlement: { state: 'FULLY_REFUNDED', refundPending: false } } as never

it.each([['corregida', 'T-1-V2'], ['devuelta de verdad', null]])('venta %s: toda la pantalla recibe la misma venta real', (_label, replacedBy) => {
  (useQuery as jest.Mock).mockReturnValue({ data: { saleVersionLinks: { replacedBy, replaces: null } } })
  render(<OrderDetail order={order} />)
  expect(mockSeen).toEqual({ header: replacedBy, actions: replacedBy, refund: replacedBy, inventory: undefined, history: undefined })
  const corrected = replacedBy !== null
  expect(mockCorrected).toEqual({ header: corrected, actions: corrected, refund: corrected, inventory: corrected, history: corrected })
  expect(screen.queryByText(/La venta real es T-1-V2/) !== null).toBe(replacedBy !== null)
})

it('sin respuesta de versiones (cargando o fallida): la columna del pedido basta para decir «corregida»', () => {
  (useQuery as jest.Mock).mockReturnValue({ data: undefined })
  render(<OrderDetail order={{ ...(order as object), boardColumnId: 'CORRECTED' } as never} />)
  expect(mockCorrected).toEqual({ header: true, actions: true, refund: true, inventory: true, history: true })
  expect(mockSeen).toMatchObject({ header: null, actions: null, refund: null })
})

it('toda venta devuelta por completo consulta con cuál sigue; una pagada no', () => {
  const skips = () => (useQuery as jest.Mock).mock.calls.map(([, options]: [unknown, { skip: boolean }]) => options.skip);
  (useQuery as jest.Mock).mockClear().mockReturnValue({ data: undefined })
  const view = render(<OrderDetail order={order} />)
  expect(new Set(skips())).toEqual(new Set([false]));
  (useQuery as jest.Mock).mockClear()
  view.rerender(<OrderDetail order={{ pCodeRef: 'T-2', settlement: { state: 'PAID', refundPending: false } } as never} />)
  expect(new Set(skips())).toEqual(new Set([true]))
})
