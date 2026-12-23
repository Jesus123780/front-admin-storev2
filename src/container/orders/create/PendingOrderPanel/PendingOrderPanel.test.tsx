import {
 fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) =>
    <button type='button' onClick={onClick} disabled={disabled}>{children}</button>,
  OperationStatus: ({ title, reference, description, actions }: { title: string, reference?: string, description?: React.ReactNode, actions?: React.ReactNode }) => (
    <section role='alert' aria-label={title}>{reference}{description}{actions}</section>
  )
}))

// eslint-disable-next-line import/first
import { PendingOrderPanel } from './index'

const handlers = () => ({ onDiscard: jest.fn(), onConvert: jest.fn(), onReload: jest.fn() })
const charged = { kind: 'CHARGED' as const, message: 'La orden ESP-1 ya se cobró.', saleReference: 'T-9' }
const changed = { kind: 'CHANGED' as const, message: 'La orden cambió.', saleReference: null }
const click = (name: string) => { fireEvent.click(screen.getByRole('button', { name })) }

it('ya cobrada: muestra la venta y convertir en venta nueva exige confirmar que se cobra otra vez', () => {
  const h = handlers()
  render(<PendingOrderPanel issue={charged} busy={false} {...h} />)
  expect(screen.getByRole('alert', { name: 'Esta orden ya se cobró' })).toHaveTextContent('T-9')
  click('Convertir en venta nueva')
  expect(h.onConvert).not.toHaveBeenCalled()
  expect(screen.getByText(/Se cobrará otra vez/)).toBeInTheDocument()
  click('Cancelar')
  expect(h.onConvert).not.toHaveBeenCalled()
  click('Convertir en venta nueva')
  click('Sí, es una venta nueva')
  expect([h.onConvert.mock.calls.length, h.onDiscard.mock.calls.length]).toEqual([1, 0])
})

it('ya cobrada: vaciar el carrito se confirma y no convierte la venta', () => {
  const h = handlers()
  render(<PendingOrderPanel issue={charged} busy={false} {...h} />)
  click('Vaciar carrito')
  expect(h.onDiscard).not.toHaveBeenCalled()
  click('Sí, vaciar carrito')
  expect([h.onDiscard.mock.calls.length, h.onConvert.mock.calls.length]).toEqual([1, 0])
})

it('cambiada: ofrece actualizar, con aviso de lo que se pierde, y no ofrece cobrar aparte', () => {
  const h = handlers()
  render(<PendingOrderPanel issue={changed} busy={false} {...h} />)
  expect(screen.queryByRole('button', { name: 'Convertir en venta nueva' })).toBeNull()
  click('Actualizar la orden')
  expect(h.onReload).not.toHaveBeenCalled()
  click('Sí, actualizar')
  expect(h.onReload).toHaveBeenCalledTimes(1)
})
