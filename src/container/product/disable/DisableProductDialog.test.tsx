import {
  act, fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import { DisableProductDialog } from './DisableProductDialog'

const mockDisable = jest.fn()
let mockImpact: Record<string, unknown> | null = null
let mockLoading = false

jest.mock('npm-pkg-hook', () => ({
  useDisableProduct: () => ({ disable: mockDisable, loading: mockLoading }),
  useProductDisableImpact: () => ({ impact: mockImpact, loading: false, failed: false })
}))

jest.mock('pkg-components', () => ({
  AlertInfo: ({ message, role }: { message: string, role?: string }) => <div role={role}>{message}</div>,
  AwesomeModal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Button: ({ children, disabled, onClick }: { children: ReactNode, disabled?: boolean, onClick?: () => void }) => (
    <button disabled={disabled} type='button' onClick={onClick}>{children}</button>
  ),
  numberFormat: (value: number) => `$${value}`,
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

  const unit = (over: Record<string, unknown>) => ({ unitType: 'PRODUCT', unitId: 'p1', name: 'Pizza', stock: 10, reserved: 0, blocked: 0, ...over })

  it('unidades vencidas sin ninguna cuenta: dice que están apartadas y no habla de cuentas ni autorización', () => {
    mockImpact = impact({ totalReserved: 10, units: [unit({ reserved: 10, blocked: 10 })] })
    setup()
    expect(screen.getByText('10 unidades (10 apartadas)')).toBeTruthy()
    expect(screen.getByText('10 unidades están apartadas por daño o vencimiento. No están en ninguna cuenta.')).toBeTruthy()
    expect(screen.queryByText(/no se podrán cobrar|autorización/)).toBeNull()
  })

  it('con cuentas y apartadas a la vez separa cada cifra', () => {
    mockImpact = impact({ totalReserved: 7, units: [unit({ reserved: 5, blocked: 2 }), unit({ unitType: 'EXTRA', unitId: 'x1', name: 'Queso', reserved: 2, blocked: 2 })] })
    setup()
    expect(screen.getByText('10 unidades (3 en cuentas o pedidos · 2 apartadas)')).toBeTruthy()
    expect(screen.getByText(/^4 unidades están apartadas/)).toBeTruthy()
    expect(screen.getByText(/^Hay 3 unidades comprometidas en mesas abiertas.*requiere autorización/)).toBeTruthy()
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
    expect(screen.getByPlaceholderText(/merma/)).toBeTruthy()
  })

  it('el error del servidor se anuncia con role alert', async () => {
    mockDisable.mockResolvedValue({ success: false, message: 'Rechazado' })
    setup()
    await act(async () => { fireEvent.click(screen.getByText('Eliminar', { selector: 'button' })) })
    expect(screen.getByRole('alert').textContent).toBe('Rechazado')
  })
})

describe('cuentas sin existencias y platos que lo usan', () => {
  it('un plato sin existencias en cuentas abiertas avisa dónde está y que pide autorización', () => {
    mockImpact = impact({ totalUnits: 0, openTabs: 2, openOrders: 1 })
    setup()
    expect(screen.getByText('Está en 2 cuentas abiertas y 1 pedido en espera. Esas cuentas no se podrán cobrar hasta reactivar el producto o anular la línea, y eliminarlo requiere autorización de inventario.')).toBeTruthy()
  })

  it('sin cuentas ni unidades comprometidas no habla de autorización', () => {
    mockImpact = impact({ openTabs: 0, openOrders: 0 })
    setup()
    expect(screen.queryByText(/autorización/)).toBeNull()
  })

  it('insumo: el aviso cambia según se conserve o se dé de baja el inventario', () => {
    mockImpact = impact({ recipeDishes: ['Hamburguesa'] })
    setup()
    expect(screen.getByText(/^Es insumo de Hamburguesa\. Ese plato se seguirá vendiendo mientras quede inventario/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Dar de baja el inventario/))
    expect(screen.queryByText(/se seguirá vendiendo/)).toBeNull()
    expect(screen.getByText(/ese plato no se podrá vender hasta que restaures este producto y registres una entrada, o lo quites de la receta/)).toBeTruthy()
  })
})

describe('valor en libros y baja desde Productos eliminados', () => {
  const held = (over: Record<string, unknown> = {}) => ({ units: 5, bookValue: '5000.00', uncontrolledValue: '0.00', uncostedUnits: 0, ...over })
  const writeOffButton = () => screen.getByText('Dar de baja', { selector: 'button' }) as HTMLButtonElement

  it('solo ofrece dar de baja, exige motivo y envía el estado que vio', async () => {
    mockImpact = impact({ state: 0, held: held() })
    mockDisable.mockResolvedValue({ success: true, message: 'ok' })
    const { onDisabled } = setup({ writeOffOnly: true })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText('Inventario registrado (5 unidades · $5000 al costo):')).toBeTruthy()
    expect(writeOffButton().disabled).toBe(true)
    fireEvent.change(screen.getByPlaceholderText(/merma/), { target: { value: ' Vencido ' } })
    await act(async () => { fireEvent.click(writeOffButton()) })
    expect(mockDisable).toHaveBeenCalledWith({ pId: 'p1', inventory: 'WRITE_OFF', reason: 'Vencido', expectedState: 0 })
    expect(onDisabled).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['sin existencias', { totalUnits: 0 }, true, /ya no tiene existencias/],
    ['sin permiso de inventario', {}, false, /requiere permiso de inventario/]
  ])('%s no deja confirmar', (_name, over, canWriteOff, message) => {
    mockImpact = impact({ state: 0, held: held(), ...over })
    setup({ writeOffOnly: true, canWriteOff })
    expect(screen.getByText(message)).toBeTruthy()
    const reason = screen.queryByPlaceholderText(/merma/)
    if (reason) {fireEvent.change(reason, { target: { value: 'x' } })}
    expect(writeOffButton().disabled).toBe(true)
  })

  it('avisa del valor que quedó sin control de stock y no lo suma a lo que se da de baja', () => {
    mockImpact = impact({ held: held({ bookValue: '6800.00', uncontrolledValue: '1800.00' }) })
    setup()
    expect(screen.getByText(/5 unidades · \$5000 al costo/)).toBeTruthy()
    expect(screen.getByText(/^La contabilidad conserva \$1800 de unidades que dejaste de contar/)).toBeTruthy()
  })

  it('al eliminar conservando no envía estado esperado; al dar de baja remite lo devuelto a la nota crédito', async () => {
    mockImpact = impact({ held: held({ uncostedUnits: 2 }) })
    mockDisable.mockResolvedValue({ success: true, message: 'ok' })
    setup()
    await act(async () => { fireEvent.click(screen.getByText('Eliminar', { selector: 'button' })) })
    expect(mockDisable.mock.calls[0][0]).toEqual({ pId: 'p1', inventory: 'KEEP', reason: undefined, expectedState: undefined })
    fireEvent.click(screen.getByLabelText(/Dar de baja el inventario/))
    expect(screen.getByText(/2 unidades sin costo conocido salen del inventario sin asiento contable.*nota crédito en Compras/)).toBeTruthy()
  })
})
