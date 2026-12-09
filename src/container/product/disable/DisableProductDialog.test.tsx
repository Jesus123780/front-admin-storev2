import {
  act, fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import { DisableProductDialog } from './DisableProductDialog'

const mockDisable = jest.fn()
let mockImpact: Record<string, unknown> | null = null
let mockLoading = false

jest.mock('./useDisableProduct', () => ({
  useDisableProduct: () => ({ disable: mockDisable, loading: mockLoading }),
  useProductDisableImpact: () => ({ impact: mockImpact, loading: false, failed: false })
}))

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message, role }: { message: string, role?: string }) => <div role={role}>{message}</div>,
  AwesomeModal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Button: ({ children, disabled, onClick }: { children: ReactNode, disabled?: boolean, onClick?: () => void }) => (
    <button disabled={disabled} type='button' onClick={onClick}>{children}</button>
  ),
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>
}))

const impact = (over: Record<string, unknown> = {}) => ({
  pId: 'p1', name: 'Pizza', state: 1, totalUnits: 5, totalReserved: 0, units: [], ...over
})

const setup = (props: Partial<React.ComponentProps<typeof DisableProductDialog>> = {}) => {
  const onDisabled = jest.fn()
  render(<DisableProductDialog product={{ pId: 'p1', pName: 'Pizza' }} onClose={jest.fn()} onDisabled={onDisabled} {...props} />)

  return { onDisabled }
}

beforeEach(() => {
  mockDisable.mockReset()
  mockImpact = impact()
  mockLoading = false
})

describe('DisableProductDialog', () => {
  it('doble clic en Eliminar: una sola mutación y un solo onDisabled', async () => {
    let resolve: (value: unknown) => void = () => undefined
    mockDisable.mockReturnValue(new Promise(r => { resolve = r }))
    const { onDisabled } = setup()
    const button = screen.getByText('Eliminar', { selector: 'button' })
    fireEvent.click(button)
    fireEvent.click(button)
    await act(async () => { resolve({ success: true, message: 'ok' }) })
    expect(mockDisable).toHaveBeenCalledTimes(1)
    expect(onDisabled).toHaveBeenCalledTimes(1)
  })

  it('bloquea los botones mientras guarda', () => {
    mockLoading = true
    setup()
    expect((screen.getByText('Eliminar', { selector: 'button' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByText('Cancelar') as HTMLButtonElement).disabled).toBe(true)
  })

  it('aviso de unidades comprometidas indica que no se podrán cobrar', () => {
    mockImpact = impact({ totalReserved: 2 })
    setup()
    expect(screen.getByText(/no se podrán cobrar hasta reactivar el producto o anular la línea/)).toBeTruthy()
  })

  it('producto archivado: avisa y no permite eliminar', () => {
    mockImpact = impact({ state: -1 })
    setup()
    expect(screen.getByText(/archivado/)).toBeTruthy()
    const button = screen.getByText('Eliminar', { selector: 'button' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(mockDisable).not.toHaveBeenCalled()
  })

  it('sin permiso de inventario deshabilita dar de baja y avisa', () => {
    setup({ canWriteOff: false })
    expect((screen.getByLabelText(/Dar de baja el inventario/) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('Requiere permiso de inventario.')).toBeTruthy()
  })

  it('con permiso permite dar de baja y enfoca el motivo', () => {
    setup()
    fireEvent.click(screen.getByLabelText(/Dar de baja el inventario/))
    expect(screen.getByPlaceholderText(/descontinuado/)).toBeTruthy()
  })

  it('el error del servidor se anuncia con role alert', async () => {
    mockDisable.mockResolvedValue({ success: false, message: 'Rechazado' })
    setup()
    await act(async () => { fireEvent.click(screen.getByText('Eliminar', { selector: 'button' })) })
    expect(screen.getByRole('alert').textContent).toBe('Rechazado')
  })
})
