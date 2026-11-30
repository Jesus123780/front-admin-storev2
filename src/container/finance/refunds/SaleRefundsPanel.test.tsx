import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { SaleRefundsPanel } from './SaleRefundsPanel'

const request = jest.fn()
let busy = false
// Permissions are covered by the access layer; this suite tests the refund flow.
jest.mock('../../../context/AccessContext', () => ({
  useAccess: () => ({ canOperation: () => true })
}))

jest.mock('npm-pkg-hook', () => ({
  useSaleRefunds: () => ({
    preview: {
      paymentKind: 'CARD',
      refundableMerchandiseMinor: '2000000',
      lines: [{ shoppingCartId: 'line-1', productName: 'Pizza', remainingQuantity: 2, soldQuantity: 2 }]
    },
    refunds: [],
    busy,
    loading: false,
    error: null,
    request,
    confirmExternal: jest.fn(),
    cancel: jest.fn()
  }),
  useSaleRefundAccounting: () => ({ data: null, refetch: jest.fn(async () => undefined) })
}))
jest.mock('pkg-components', () => ({
  // Formato numérico real (sin componentes): mismos separadores y moneda que la app.
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

const renderPanel = () => render(
  <Context.Provider value={{ sendNotification: jest.fn() } as never}>
    <SaleRefundsPanel />
  </Context.Provider>
)
const search = () => {
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: 'SALE-1' } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form')!)
}

describe('SaleRefundsPanel', () => {
  beforeEach(() => { busy = false; request.mockReset() })
  afterEach(() => jest.restoreAllMocks())

  it('tras una devolución confirmada limpia cantidades y motivo para no repetirla con otro clic', async () => {
    request.mockResolvedValue({ status: 'PENDING_EXTERNAL' })
    renderPanel()
    search()
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Llegó fría' } })
    await act(async () => { fireEvent.click(screen.getByText('Solicitar devolución externa')) })
    expect(request).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Cantidad') as HTMLInputElement).value).toBe('0')
    expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByText('Solicitar devolución externa') as HTMLButtonElement).disabled).toBe(true)
  })

  it('con un formulario a medias pide confirmar antes de buscar otra venta', () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
    renderPanel()
    search()
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Llegó fría' } })
    fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: 'SALE-2' } })
    fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form')!)
    expect(confirm).toHaveBeenCalled()
    expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).value).toBe('Llegó fría')
  })

  it('mientras procesa bloquea salir de la página', () => {
    busy = true
    renderPanel()
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
