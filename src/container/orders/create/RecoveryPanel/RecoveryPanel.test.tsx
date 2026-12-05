import {
 fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import type { RecoveryPhase } from '../checkout-outcome'

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) =>
    <button type='button' onClick={onClick} disabled={disabled}>{children}</button>,
  OperationStatus: ({ title, reference, description, facts, actions }: {
    title: string, reference?: string, description?: React.ReactNode, facts?: Array<{ label: string, value: string }>, actions?: React.ReactNode
  }) => (
    <section role='alert' aria-label={title}>
      {reference}{description}
      {facts?.map(f => <span key={f.label}>{f.label} {f.value}</span>)}
      {actions}
    </section>
  )
}))

// eslint-disable-next-line import/first
import { RecoveryPanel } from './index'

const handlers = () => ({ onVerify: jest.fn(), onRetry: jest.fn(), onDiscard: jest.fn() })
const unknown = (canRetry: boolean): RecoveryPhase => ({ kind: 'unknown', reference: 'T-1', message: null, canRetry, cartAvailable: true })
const noCharge: RecoveryPhase = { kind: 'no-charge', reference: 'T-1', message: null, canRetry: false, cartAvailable: true }

afterEach(() => { jest.restoreAllMocks() })

it('verificar pide confirmación en línea antes de actuar (sin window.confirm)', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')
  const h = handlers()
  render(<RecoveryPanel phase={unknown(false)} busy={false} {...h} />)
  fireEvent.click(screen.getByRole('button', { name: 'Verificar cobro anterior' }))
  expect(h.onVerify).not.toHaveBeenCalled()
  const confirm = screen.getByRole('button', { name: 'Sí, verificar' })
  expect(confirm).toHaveFocus()
  fireEvent.click(confirm)
  expect(h.onVerify).toHaveBeenCalledTimes(1)
  expect(confirmSpy).not.toHaveBeenCalled()
})

it('cancelar la confirmación no ejecuta nada y vuelve a las acciones', () => {
  const h = handlers()
  render(<RecoveryPanel phase={unknown(true)} busy={false} {...h} />)
  fireEvent.click(screen.getByRole('button', { name: 'Verificar cobro anterior' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(h.onVerify).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Reintentar el mismo registro' })).toBeInTheDocument()
})

it('un cambio de fase cancela la confirmación abierta sin ejecutar la acción', () => {
  const h = handlers()
  const { rerender } = render(<RecoveryPanel phase={unknown(false)} busy={false} {...h} />)
  fireEvent.click(screen.getByRole('button', { name: 'Verificar cobro anterior' }))
  expect(screen.getByRole('button', { name: 'Sí, verificar' })).toBeInTheDocument()
  rerender(<RecoveryPanel phase={noCharge} busy={false} {...h} />)
  expect(screen.queryByRole('button', { name: 'Sí, verificar' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Descartar intento' })).toBeInTheDocument()
  expect(h.onVerify).not.toHaveBeenCalled()
})

it('reintentar el mismo registro no pide confirmación (misma referencia)', () => {
  const h = handlers()
  render(<RecoveryPanel phase={unknown(true)} busy={false} {...h} />)
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar el mismo registro' }))
  expect(h.onRetry).toHaveBeenCalledTimes(1)
})

it('descartar solo existe cuando el servidor confirmó que no hubo cobro, y se confirma', () => {
  const h = handlers()
  const { rerender } = render(<RecoveryPanel phase={unknown(false)} busy={false} {...h} />)
  expect(screen.queryByRole('button', { name: 'Descartar intento' })).toBeNull()
  rerender(<RecoveryPanel phase={noCharge} busy={false} {...h} />)
  fireEvent.click(screen.getByRole('button', { name: 'Descartar intento' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, descartar intento' }))
  expect(h.onDiscard).toHaveBeenCalledTimes(1)
  // Verificar sigue disponible (no se pierde la acción original).
  expect(screen.getByRole('button', { name: 'Verificar cobro anterior' })).toBeInTheDocument()
})

it('mientras procesa, las acciones están deshabilitadas', () => {
  render(<RecoveryPanel phase={unknown(true)} busy {...handlers()} />)
  expect(screen.getByRole('button', { name: 'Verificar cobro anterior' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Reintentar el mismo registro' })).toBeDisabled()
})

it('storage-issue: muestra el estado sin acciones de cobro', () => {
  render(<RecoveryPanel phase={{ kind: 'storage-issue', message: 'Almacenamiento no disponible.', cartAvailable: false }} busy={false} {...handlers()} />)
  expect(screen.getByRole('alert', { name: 'Revisión de caja requerida' })).toBeInTheDocument()
  expect(screen.getByText('¿El carrito sigue disponible? No')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})
