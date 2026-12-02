import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <div role='alert'>{message}</div>,
  AwesomeModal: ({ show, children }: { show: boolean, children: React.ReactNode }) => (show ? <div role='dialog'>{children}</div> : null),
  Button: ({ children, type = 'button', disabled }: { children: React.ReactNode, type?: 'button' | 'submit', disabled?: boolean }) => (
    <button disabled={disabled} type={type}>{children}</button>
  ),
  // Teléfono controlado: cualquier valor de 10+ dígitos se considera válido.
  PhoneInput: ({ id, value, onChangeDetails }: { id: string, value: string, onChangeDetails: (d: { isValid: boolean, internationalNumber: string }) => void }) => (
    <input
      id={id}
      value={value}
      onChange={event => onChangeDetails({ isValid: event.target.value.replace(/\D/g, '').length >= 10, internationalNumber: event.target.value })}
    />
  ),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

// El selector real consulta sesiones de WhatsApp: aquí se elige el remitente con un botón.
jest.mock('../../management/components/employees/WhatsappSenderPicker', () => ({
  WhatsappSenderPicker: ({ value, onChange }: { value: string | null, onChange: (v: string) => void }) => (
    <div>
      <button type='button' onClick={() => onChange('STORE')}>Usar WhatsApp del comercio</button>
      <span>remitente:{value ?? 'ninguno'}</span>
    </div>
  )
}))

jest.mock('../create/modalLayers', () => ({ useModalLayer: () => 10 }))

// eslint-disable-next-line import/first
import {
 SEND_SALE_RECEIPT_WHATSAPP, SendReceiptWhatsapp, SendReceiptWhatsappModal 
} from '.'

const mock = (result: { success: boolean, status: string, message: string, phone: string | null }): MockedResponse => ({
  request: { query: SEND_SALE_RECEIPT_WHATSAPP, variables: { saleId: 'T-1', phone: '+57 300 123 4567', sender: 'STORE' } },
  result: { data: { sendSaleReceiptWhatsapp: { __typename: 'SendSaleReceiptWhatsappResult', ...result } } }
})

const renderForm = (mocks: MockedResponse[], props: Partial<React.ComponentProps<typeof SendReceiptWhatsapp>> = {}) =>
  render(
    <MockedProvider addTypename mocks={mocks}>
      <SendReceiptWhatsapp saleCode='T-1' {...props} />
    </MockedProvider>
  )

describe('SendReceiptWhatsapp', () => {
  it('envía el comprobante con el teléfono y el remitente elegidos y muestra la confirmación', async () => {
    const onSent = jest.fn()
    renderForm([mock({ success: true, status: 'SENT', message: 'Factura enviada por WhatsApp a +573001234567.', phone: '573001234567' })], {
      defaultPhone: '+57 300 123 4567',
      clientName: 'Ana Gómez',
      onSent
    })

    expect(screen.getByText('#T-1')).toBeInTheDocument()
    expect(screen.getByText('Ana Gómez')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Usar WhatsApp del comercio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar comprobante por WhatsApp' }))

    expect(await screen.findByText('Comprobante enviado')).toBeInTheDocument()
    expect(screen.getByText('Factura enviada por WhatsApp a +573001234567.')).toBeInTheDocument()
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ success: true, status: 'SENT' }))
    expect(screen.getByRole('button', { name: 'Enviar de nuevo' })).toBeInTheDocument()
  })

  it('muestra el motivo cuando el backend no envía (p. ej. WhatsApp desconectado)', async () => {
    renderForm([mock({ success: false, status: 'SENDER_NOT_AVAILABLE', message: 'El WhatsApp seleccionado no está conectado.', phone: '573001234567' })], {
      defaultPhone: '+57 300 123 4567'
    })
    fireEvent.click(screen.getByRole('button', { name: 'Usar WhatsApp del comercio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar comprobante por WhatsApp' }))

    expect(await screen.findByText('No se envió el comprobante')).toBeInTheDocument()
    expect(screen.getByText('El WhatsApp seleccionado no está conectado.')).toBeInTheDocument()
  })

  it('no llama al backend sin teléfono válido ni sin remitente', async () => {
    renderForm([])
    fireEvent.click(screen.getByRole('button', { name: 'Enviar comprobante por WhatsApp' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ingresa un número de WhatsApp válido.')

    fireEvent.change(screen.getByLabelText('WhatsApp del cliente'), { target: { value: '+57 300 123 4567' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar comprobante por WhatsApp' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Selecciona un WhatsApp conectado.'))
  })

  it('el modal solo monta el formulario cuando está abierto', () => {
    const { rerender } = render(
      <MockedProvider mocks={[]}>
        <SendReceiptWhatsappModal onClose={() => undefined} saleCode='T-1' show={false} />
      </MockedProvider>
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(
      <MockedProvider mocks={[]}>
        <SendReceiptWhatsappModal onClose={() => undefined} saleCode='T-1' show />
      </MockedProvider>
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('#T-1')
  })
})
