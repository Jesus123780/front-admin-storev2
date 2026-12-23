/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import React from 'react'

import { QrCode } from './main.qr'

jest.mock('pkg-components', () => ({
  CopyToClipboard: ({ text }: { text: string }) => <span data-testid='link'>{text}</span>,
  Icon: () => null,
  ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr'>{value}</span>,
  Text: ({ children }: { children: React.ReactNode }) => <p>{children}</p>
}))

const desktop = (lanUrl: string | null) => {
  Object.assign(window, { posRuntime: { getEndpoints: async () => ({ lanUrl }) } })
}

describe('QR del inicio', () => {
  afterEach(() => { Reflect.deleteProperty(window, 'posRuntime') })

  it('en escritorio enlaza el puerto abierto a la red, no el de la ventana', async () => {
    desktop('http://192.168.10.10:62352')
    render(<QrCode />)
    expect((await screen.findByTestId('qr')).textContent).toBe('http://192.168.10.10:62352')
    expect(screen.getByTestId('link').textContent).toBe('http://192.168.10.10:62352')
  })

  it('con el acceso por red apagado lo dice y no muestra un enlace que no abre', async () => {
    desktop(null)
    render(<QrCode />)
    expect(await screen.findByText(/desactivado o sin red local/)).toBeTruthy()
    expect(screen.queryByTestId('qr')).toBeNull()
  })
})
