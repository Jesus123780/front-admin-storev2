import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, children, onHide }: { show: boolean, children: React.ReactNode, onHide?: () => void }) => (show ? <div><button type='button' onClick={onHide}>Cerrar modal</button>{children}</div> : null),
  getGlobalStyle: (token: string) => `var(${token})`,
  Icon: () => null,
  numberFormat: (value: number, options?: Intl.NumberFormatOptions) => `$ ${value.toLocaleString('es-CO', { minimumFractionDigits: options?.minimumFractionDigits, maximumFractionDigits: options?.maximumFractionDigits })}`,
  ROUTES: { orders: '/orders' },
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children, id }: { children: React.ReactNode, id?: string }) => <span id={id}>{children}</span>
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { large: 'large' } }))
jest.mock('../modalLayers', () => ({ useModalLayer: () => 10 }))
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

  it('muestra los centavos del total en vez de redondearlo a pesos', () => {
    render(<SuccessSaleModal {...baseProps} total={200.5} />)
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByText('$ 200,50')).toBeInTheDocument()
    expect(screen.queryByText(/201/)).toBeNull()
  })

  it('con redondeo de efectivo muestra la venta registrada y lo cobrado', () => {
    render(<SuccessSaleModal {...baseProps} collected={200} total={200.5} />)
    expect(screen.getByText('Total de la venta').nextSibling).toHaveTextContent('$ 200,50')
    expect(screen.getByText('Cobrado en efectivo').nextSibling).toHaveTextContent('$ 200,00')
  })

  it('total sin centavos: mismo formato del cobro, con dos decimales', () => {
    render(<SuccessSaleModal {...baseProps} total={600000} />)
    expect(screen.getByText('Total').nextSibling).toHaveTextContent('$ 600.000,00')
  })

  it('"Enviar por WhatsApp" abre el envío con la venta y el teléfono del cliente', () => {
    render(<SuccessSaleModal {...baseProps} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Enviar por WhatsApp/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Enviar T-62356837 a +57 300 123 4567')
  })

  it('imprimir, descargar, ver pedido y nueva venta llaman a sus acciones', () => {
    render(<SuccessSaleModal {...baseProps} />)
    fireEvent.click(screen.getByRole('button', { name: /Imprimir comprobante/ }))
    expect(baseProps.handlePrint).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Descargar PDF/ }))
    expect(baseProps.handleDownLoad).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Ver pedido/ }))
    expect((baseProps.router as unknown as { push: jest.Mock }).push).toHaveBeenCalledWith('/orders/T-62356837')
    fireEvent.click(screen.getByRole('button', { name: 'Nueva venta' }))
    expect(baseProps.setOpenCurrentSale).toHaveBeenCalledWith(false)
  })
})

it('muestra el ajuste guardado y el estado del envío para esta venta', () => {
  const info = { automatic: true, storeDefault: false, copies: 2 } as const
  const { rerender } = render(<SuccessSaleModal {...baseProps} printInfo={{ ...info, status: 'sending' }}
    canViewPrinters canEditReceiptSettings printerLabel='Caja principal' />)
  expect(screen.getByRole('status')).toHaveTextContent('Enviando')
  expect(screen.getByText('Caja principal')).toBeInTheDocument()
  expect(screen.getByText('Envío automático')).toBeInTheDocument()
  expect(screen.getByText('Manual', { exact: true })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Configurar impresoras' })).toHaveAttribute('href', '/configuration/printers')
  expect(screen.getByRole('link', { name: 'Editar ajustes de recibos' })).toHaveAttribute('href', '/configuration/general#settings-receipt')
  expect(screen.getByRole('button', { name: /Imprimir comprobante/ })).toBeDisabled()

  rerender(<SuccessSaleModal {...baseProps} printInfo={{ ...info, status: 'sent' }} />)
  expect(screen.getByRole('status')).toHaveTextContent('Enviado a imprimir')
  expect(screen.getByRole('button', { name: /Reimprimir comprobante/ })).toBeEnabled()
  expect(screen.queryByRole('link', { name: 'Configurar impresoras' })).not.toBeInTheDocument()
})

it('muestra el documento electrónico de la venta cuando lo recibe', () => {
  render(<SuccessSaleModal {...baseProps} fiscalSection={<p>EPOS1</p>} />)
  expect(screen.getByText('EPOS1')).toBeInTheDocument()
})

describe('SuccessSaleModal en teléfono', () => {
  beforeEach(() => { jest.clearAllMocks() })

  it.each(['Cerrar modal', 'Terminar'])('«%s» cierra de una vez la confirmación y el punto de venta', name => {
    render(<SuccessSaleModal {...baseProps} compact />)
    fireEvent.click(screen.getByRole('button', { name }))
    expect(baseProps.setOpenCurrentSale).toHaveBeenCalledWith(false)
    expect(baseProps.handleCloseModal).toHaveBeenCalledTimes(1)
  })

  it('«Nueva venta» deja abierto el punto de venta', () => {
    render(<SuccessSaleModal {...baseProps} compact />)
    fireEvent.click(screen.getByRole('button', { name: 'Nueva venta' }))
    expect(baseProps.setOpenCurrentSale).toHaveBeenCalledWith(false)
    expect(baseProps.handleCloseModal).not.toHaveBeenCalled()
  })

  it('en escritorio la X solo cierra la confirmación', () => {
    render(<SuccessSaleModal {...baseProps} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar modal' }))
    expect(baseProps.handleCloseModal).not.toHaveBeenCalled()
  })
})
