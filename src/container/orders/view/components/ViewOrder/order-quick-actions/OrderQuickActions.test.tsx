import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import { OrderQuickActions } from '.'

const push = jest.fn()
const notify = jest.fn()
const download = jest.fn()

const mockAccess = { ready: false, views: [] as string[] }
jest.mock('@/context/AccessContext', () => ({
  useAccess: () => ({ ready: mockAccess.ready, canAny: (views: string[]) => views.some(view => mockAccess.views.includes(view)) })
}))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  Tooltip: ({ text, children }: { text: string, children: React.ReactNode }) => <>{children}<span role='tooltip'>{text}</span></>
}))
jest.mock('../../../../receipt-whatsapp', () => ({ SendReceiptWhatsappModal: () => <div role='dialog'>WhatsApp</div> }))
jest.mock('../../../../report/useOrderReceiptPdf', () => ({ useOrderReceiptPdf: () => ({ download, downloading: false }) }))

type State = 'PAID' | 'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED' | 'CANCELLED'
const renderActions = (state: State | null, extra: Partial<React.ComponentProps<typeof OrderQuickActions>> = {}) => render(
  <Context.Provider value={{ sendNotification: notify } as never}>
    <OrderQuickActions pCodeRef='T-49850249' settlement={state ? { state, refundPending: false } as never : null} {...extra} />
  </Context.Provider>
)
const openMenu = () => { fireEvent.click(screen.getByRole('button', { name: /Más acciones/ })) }

beforeEach(() => { jest.clearAllMocks(); mockAccess.ready = false; mockAccess.views = [] })

describe('acciones del pedido: devolver y cancelar según el estado de la venta', () => {
  it.each<[string, State | null]>([['pagada', 'PAID'], ['con devolución parcial', 'PARTIALLY_REFUNDED'], ['sin liquidación', null]])(
    'venta %s: devolver y cancelar llevan a su página con la venta', (_label, state) => {
      renderActions(state)
      fireEvent.click(screen.getByRole('button', { name: /Devolver/ }))
      expect(push).toHaveBeenLastCalledWith('/finance/refunds?sale=T-49850249')
      openMenu()
      fireEvent.click(screen.getByRole('menuitem', { name: /Cancelar venta/ }))
      expect(push).toHaveBeenLastCalledWith('/finance/cancellations?sale=T-49850249')
    })

  it.each<[State, string]>([['CANCELLED', 'La venta está cancelada.'], ['FULLY_REFUNDED', 'La venta ya fue devuelta por completo.']])(
    'venta %s: devolver y cancelar quedan deshabilitados con el motivo', (state, reason) => {
      renderActions(state)
      const refund = screen.getByRole('button', { name: /Devolver/ })
      // Sigue enfocable para que el motivo sea accesible con teclado; el clic no navega.
      expect(refund).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('tooltip')).toHaveTextContent(reason)
      fireEvent.click(refund)
      openMenu()
      const cancel = screen.getByRole('menuitem', { name: /Cancelar venta/ })
      expect(cancel).toBeDisabled()
      expect(cancel).toHaveTextContent(reason)
      fireEvent.click(cancel)
      expect(push).not.toHaveBeenCalled()
    })

  it('venta corregida: el motivo remite a la venta real, no a una devolución', () => {
    renderActions('FULLY_REFUNDED', { replacedBy: 'T-49850249-V2' })
    expect(screen.getByRole('button', { name: /Devolver/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('tooltip')).toHaveTextContent('Esta venta se corrigió. Hazlo desde T-49850249-V2.')
  })

  it('corregida sin conocer aún la venta real: el motivo no habla de devolución', () => {
    renderActions('FULLY_REFUNDED', { corrected: true, replacedBy: null })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Esta venta se corrigió. Hazlo desde la venta real.')
  })

  it('atajo R: abre la devolución; con la venta cancelada no hace nada', () => {
    const { unmount } = renderActions('PAID')
    fireEvent.keyDown(window, { key: 'r' })
    expect(push).toHaveBeenCalledWith('/finance/refunds?sale=T-49850249')
    unmount()
    push.mockClear()
    renderActions('CANCELLED')
    fireEvent.keyDown(window, { key: 'r' })
    expect(push).not.toHaveBeenCalled()
  })

  it('los atajos se ignoran mientras se escribe o con modificadores', () => {
    renderActions('PAID')
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { key: 'r' })
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true })
    expect(push).not.toHaveBeenCalled()
    input.remove()
  })

  it('el código se codifica en la URL', () => {
    renderActions('PAID', { pCodeRef: 'T 1/2' })
    fireEvent.click(screen.getByRole('button', { name: /Devolver/ }))
    expect(push).toHaveBeenCalledWith('/finance/refunds?sale=T%201%2F2')
  })

  it('sin código no muestra acciones', () => {
    const { container } = renderActions('PAID', { pCodeRef: '' })
    expect(container).toBeEmptyDOMElement()
  })

  it('imprimir solo aparece si hay impresión disponible', () => {
    const { unmount } = renderActions('PAID')
    expect(screen.queryByRole('button', { name: /Imprimir/ })).toBeNull()
    unmount()
    const handlePrint = jest.fn()
    renderActions('PAID', { handlePrint })
    fireEvent.click(screen.getByRole('button', { name: /Imprimir/ }))
    expect(handlePrint).toHaveBeenCalledTimes(1)
  })

  it('un PDF que falla notifica el motivo', async () => {
    download.mockRejectedValueOnce(new Error('Venta sin comprobante'))
    renderActions('PAID')
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    await screen.findByRole('button', { name: /PDF/ })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(notify).toHaveBeenCalledWith({ title: 'Comprobante no disponible', description: 'Venta sin comprobante', backgroundColor: 'error' })
  })

  it('un PDF descargado notifica éxito; uno bloqueado por otra descarga en curso no', async () => {
    download.mockResolvedValueOnce(true)
    renderActions('PAID')
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'PDF descargado', backgroundColor: 'success' }))
    notify.mockClear()
    download.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(download).toHaveBeenCalledTimes(2)
    expect(notify).not.toHaveBeenCalled()
  })
})

it('un cajero no ve devolver, corregir, cancelar, libro ni conciliación; el atajo tampoco navega', () => {
  Object.assign(mockAccess, { ready: true, views: ['orders', 'cash'] })
  renderActions('PAID')
  openMenu()
  for (const name of [/Devolver/, /Corregir venta/, /Cancelar venta/, /Libro diario/, /Conciliación/]) {
    expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('menuitem', { name })).toBeNull()
  }
  expect(screen.getByRole('menuitem', { name: /Devoluciones y cancelaciones/ })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'r' })
  expect(push).not.toHaveBeenCalled()
})
