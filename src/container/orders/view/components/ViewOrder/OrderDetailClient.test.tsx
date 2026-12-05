import {
 act, fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import OrderDetailClient from './OrderDetailClient'

const getOneSalesStore = jest.fn()
const handlePrintSale = jest.fn()
const notify = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  useGetSale: () => ({ getOneSalesStore, loading: false }),
  usePrintSaleTicket: () => [handlePrintSale]
}))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  RippleButton: ({ children, onClick }: { children: React.ReactNode, onClick?: () => void }) => <button type='button' onClick={onClick}>{children}</button>
}))
// Se aísla el contenedor: la vista completa tiene sus propias pruebas por sección.
let printFromView: (() => Promise<void>) | undefined
jest.mock('@/container/orders/view/components/ViewOrder', () => ({
  __esModule: true,
  default: ({ order, loading, handlePrint }: { order: { pCodeRef?: string } | null, loading?: boolean, handlePrint?: () => Promise<void> }) => {
    printFromView = handlePrint
    return order ? <p>Orden {order.pCodeRef}</p> : <p>{loading ? 'cargando' : 'vacía'}</p>
  }
}))

const ok = (data: unknown) => ({ data: { getOneSalesStore: { success: true, data, errors: null } } })
const renderClient = (orderId: string) => render(
  <Context.Provider value={{ sendNotification: notify } as never}><OrderDetailClient orderId={orderId} /></Context.Provider>
)

beforeEach(() => {
  jest.clearAllMocks()
  getOneSalesStore.mockReset()
  handlePrintSale.mockReset()
  printFromView = undefined
})

describe('detalle del pedido /orders/[orderId]', () => {
  it('identificador vacío: error sin consultar ni reintentar', () => {
    renderClient('   ')
    expect(screen.getByRole('alert')).toHaveTextContent('El identificador de la orden no es válido.')
    expect(screen.queryByRole('button', { name: /Reintentar/ })).toBeNull()
    expect(getOneSalesStore).not.toHaveBeenCalled()
  })

  it('consulta la venta sin caché con el código normalizado y la muestra', async () => {
    getOneSalesStore.mockResolvedValue(ok({ pCodeRef: 'T-49850249' }))
    renderClient(' T-49850249 ')
    expect(screen.getByText('cargando')).toBeInTheDocument()
    expect(await screen.findByText('Orden T-49850249')).toBeInTheDocument()
    expect(getOneSalesStore).toHaveBeenCalledWith({ variables: { pCodeRef: 'T-49850249' }, fetchPolicy: 'no-cache' })
  })

  it.each([
    ['success=false', { data: { getOneSalesStore: { success: false, data: null } } }, 'No fue posible consultar esta orden.'],
    ['errores de negocio', { data: { getOneSalesStore: { success: true, data: { pCodeRef: 'x' }, errors: [{ message: 'x' }] } } }, 'No fue posible consultar esta orden.'],
    ['venta inexistente', ok(null), 'No encontramos información para esta orden.'],
    ['error de Apollo', { error: new Error('red') }, 'Ocurrió un inconveniente al consultar la información. Intenta nuevamente.']
  ])('%s: muestra el error correspondiente', async (_label, response, message) => {
    getOneSalesStore.mockResolvedValue(response)
    renderClient('T-1')
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('fallo de red: «Reintentar consulta» vuelve a consultar y muestra la venta', async () => {
    getOneSalesStore.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(ok({ pCodeRef: 'T-1' }))
    renderClient('T-1')
    fireEvent.click(await screen.findByRole('button', { name: /Reintentar consulta/ }))
    expect(await screen.findByText('Orden T-1')).toBeInTheDocument()
    expect(getOneSalesStore).toHaveBeenCalledTimes(2)
  })

  it('una respuesta tardía de otro pedido no reemplaza la del pedido actual', async () => {
    let resolveFirst: (v: unknown) => void = () => undefined
    getOneSalesStore
      .mockImplementationOnce(async () => await new Promise(resolve => { resolveFirst = resolve }))
      .mockResolvedValueOnce(ok({ pCodeRef: 'T-2' }))
    const view = renderClient('T-1')
    view.rerender(<Context.Provider value={{ sendNotification: notify } as never}><OrderDetailClient orderId='T-2' /></Context.Provider>)
    expect(await screen.findByText('Orden T-2')).toBeInTheDocument()
    await act(async () => { resolveFirst(ok({ pCodeRef: 'T-1' })) })
    expect(screen.getByText('Orden T-2')).toBeInTheDocument()
  })

  it('imprimir: éxito notifica el mensaje del servidor', async () => {
    getOneSalesStore.mockResolvedValue(ok({ pCodeRef: 'T-1' }))
    handlePrintSale.mockResolvedValue({ success: true, message: 'Enviado a Caja 1' })
    renderClient('T-1')
    await screen.findByText('Orden T-1')
    await act(async () => { await printFromView?.() })
    expect(handlePrintSale).toHaveBeenCalledWith('T-1')
    expect(notify).toHaveBeenCalledWith({ title: 'Impresión enviada', description: 'Enviado a Caja 1', backgroundColor: 'success' })
  })

  it('imprimir: fallo o impresora caída notifica error y rechaza (la acción no se da por hecha)', async () => {
    getOneSalesStore.mockResolvedValue(ok({ pCodeRef: 'T-1' }))
    handlePrintSale.mockRejectedValueOnce(new Error('sin impresora')).mockResolvedValueOnce({ success: false, message: 'Impresora sin papel' })
    renderClient('T-1')
    await screen.findByText('Orden T-1')
    await expect(printFromView?.()).rejects.toThrow('No fue posible enviar el comprobante a la impresora.')
    await expect(printFromView?.()).rejects.toThrow('Impresora sin papel')
    await waitFor(() => expect(notify).toHaveBeenLastCalledWith({ title: 'Error al imprimir', description: 'Impresora sin papel', backgroundColor: 'error' }))
  })
})
