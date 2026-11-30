import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, children }: { show: boolean, children: React.ReactNode }) => (show ? <div>{children}</div> : null),
  getGlobalStyle: (token: string) => `var(${token})`,
  Icon: () => null,
  numberFormat: (value: number) => `$ ${value.toLocaleString('es-CO')}`,
  ROUTES: { orders: '/orders' },
  Text: ({ children, id }: { children: React.ReactNode, id?: string }) => <span id={id}>{children}</span>
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { large: 'large' } }))
jest.mock('../modalLayers', () => ({ useModalLayer: () => 10 }))
jest.mock('@/utils/brand', () => ({ BRAND_NAME: 'Venty' }))
jest.mock('npm-pkg-hook', () => ({
  SalesActionTypes: { REMOVE_ALL_PRODUCTS: 'REMOVE_ALL_PRODUCTS' },
  useManageQueryParams: () => ({ handleCleanQuery: jest.fn() })
}))

const sendModal = jest.fn()
jest.mock('../../receipt-whatsapp', () => ({
  SendReceiptWhatsappModal: (props: { show: boolean, saleCode: string, defaultPhone?: string | null }) => {
    sendModal(props)
    return props.show ? <div role='dialog'>Enviar {props.saleCode} a {props.defaultPhone}</div> : null
  }
}))

// eslint-disable-next-line import/first
import { SuccessSaleModal } from '.'

const baseProps = {
  code: 'T-62356837',
  router: { push: jest.fn() } as never,
  openCurrentSale: true,
  setOpenCurrentSale: jest.fn(),
  dispatch: jest.fn(),
  handlePrint: jest.fn(),
  handleDownLoad: jest.fn(),
  handleCloseModal: jest.fn(),
  total: 14000,
  clientName: 'Ana Gómez',
  clientPhone: '+57 300 123 4567'
}

describe('SuccessSaleModal', () => {
  it('confirma la venta con referencia, total y cliente', () => {
    render(<SuccessSaleModal {...baseProps} />)
    expect(screen.getByText('¡Venta registrada!')).toBeInTheDocument()
    expect(screen.getByText('#T-62356837')).toBeInTheDocument()
    expect(screen.getByText(/14\.000/)).toBeInTheDocument()
    expect(screen.getByText('Ana Gómez')).toBeInTheDocument()
  })

  it('"Enviar por WhatsApp" abre el envío con la venta y el teléfono del cliente', () => {
    render(<SuccessSaleModal {...baseProps} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Enviar por WhatsApp/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Enviar T-62356837 a +57 300 123 4567')
  })

  it('imprimir, descargar, ver pedido y nueva venta llaman a sus acciones', () => {
    render(<SuccessSaleModal {...baseProps} />)
    fireEvent.click(screen.getByRole('button', { name: /Imprimir factura/ }))
    expect(baseProps.handlePrint).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Descargar PDF/ }))
    expect(baseProps.handleDownLoad).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Ver pedido/ }))
    expect((baseProps.router as unknown as { push: jest.Mock }).push).toHaveBeenCalledWith('/orders/T-62356837')
    fireEvent.click(screen.getByRole('button', { name: 'Nueva venta' }))
    expect(baseProps.setOpenCurrentSale).toHaveBeenCalledWith(false)
  })
})
