import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { SaleRefundsPanel } from './SaleRefundsPanel'

const request = jest.fn()
const quoteCash = jest.fn()
let busy = false
let paymentKind = 'CARD'
// Permissions are covered by the access layer; this suite tests the refund flow.
jest.mock('../../../context/AccessContext', () => ({
  useAccess: () => ({ canOperation: () => true })
}))

jest.mock('npm-pkg-hook', () => ({
  useSaleRefunds: () => ({
    preview: {
      paymentKind,
      refundableMerchandiseMinor: '2000000',
      lines: [{ shoppingCartId: 'line-1', productName: 'Pizza', remainingQuantity: 2, soldQuantity: 2 }]
    },
    refunds: [],
    busy,
    loading: false,
    error: null,
    request,
    quoteCash,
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
    <SaleRefundsPanel cashSessionId={paymentKind === 'CASH' ? 'session-1' : null} />
  </Context.Provider>
)
const search = () => {
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: 'SALE-1' } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form')!)
}

describe('SaleRefundsPanel', () => {
  beforeEach(() => { busy = false; paymentKind = 'CARD'; request.mockReset(); quoteCash.mockReset() })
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

  it('efectivo: muestra el importe exacto cotizado por el servidor antes de registrar la entrega', async () => {
    paymentKind = 'CASH'
    quoteCash.mockResolvedValue({ amountMinor: '1002000', cashMinor: '1000000', roundingMinor: '-2000', representable: true })
    request.mockResolvedValue({ status: 'COMPLETED' })
    renderPanel()
    search()
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Llegó fría' } })
    await act(async () => { fireEvent.click(screen.getByText('Revisar devolución de efectivo')) })
    expect(quoteCash).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'SALE-1', scope: 'SELECTED', cashSessionId: 'session-1' }))
    expect(request).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Entrega exactamente')
    expect(screen.getByRole('alert')).toHaveTextContent('redondeo del cobro original')
    await act(async () => { fireEvent.click(screen.getByText('Confirmar entrega de efectivo')) })
    expect(request).toHaveBeenCalledTimes(1)
    // El servidor recibe el efectivo que vio el cajero y lo exige.
    expect(request.mock.calls[0][0]).toMatchObject({ expectedCashMinor: '1000000', cashSessionId: 'session-1' })
  })

  it('efectivo: sin cotización no se arma la entrega', async () => {
    paymentKind = 'CASH'
    quoteCash.mockRejectedValue(new Error('caída'))
    renderPanel()
    search()
    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Llegó fría' } })
    await act(async () => { fireEvent.click(screen.getByText('Revisar devolución de efectivo')) })
    expect(screen.queryByText('Confirmar entrega de efectivo')).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })
})
