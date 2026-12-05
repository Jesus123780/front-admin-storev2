import {
 fireEvent, render, screen 
} from '@testing-library/react'

import { CommitmentsLocatorButton } from './index'

const hookCalls: Array<{ unitId: string | null, unitType: string }> = []
const releaseAnomalies = jest.fn()
let canUpdate = false
let canApprove = false
let canSell = false
const setSalesOpen = jest.fn()
const setPendingOrderToOpen = jest.fn()

jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ setSalesOpen: (...args: unknown[]) => setSalesOpen(...args), setPendingOrderToOpen: (...args: unknown[]) => setPendingOrderToOpen(...args) }) }
})

jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'store-1' }],
  useInventoryCommitmentLocator: (args: { unitId: string | null, unitType: string }) => {
    hookCalls.push(args)
    return { locator: null, loading: false, error: undefined, refetch: jest.fn(), releaseAnomalies }
  }
}))
jest.mock('pkg-components', () => ({
  CommitmentsLocator: ({ productName, onReleaseAnomalies, onOpenPending }: { productName?: string, onReleaseAnomalies?: unknown, onOpenPending?: (id: string) => void }) =>
    <div aria-label={productName} data-release={onReleaseAnomalies ? 'yes' : 'no'} role='dialog'>
      {onOpenPending && <button type='button' onClick={() => onOpenPending('order-1')}>Abrir pedido</button>}
    </div>
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: (module: string, action?: string) => module === 'orders' ? canSell : action === 'approve' ? canApprove : canUpdate }) }))

describe('CommitmentsLocatorButton', () => {
  beforeEach(() => { hookCalls.length = 0; canUpdate = false; canApprove = false; canSell = false; setSalesOpen.mockClear(); setPendingOrderToOpen.mockClear() })

  it('sin unidades comprometidas no se muestra', () => {
    const { container } = render(<CommitmentsLocatorButton count={0} name='Combo' unitId='p1' />)
    expect(container.firstChild).toBeNull()
  })

  it('consulta solo al abrir, con el tipo de unidad; liberar con inventory.update + approve', () => {
    canUpdate = true
    canApprove = true
    render(<CommitmentsLocatorButton count={2} name='Queso' unitId='ex1' unitType='EXTRA' />)
    expect(hookCalls.every(call => call.unitId === null)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '2 en pedidos' }))
    expect(hookCalls.at(-1)).toMatchObject({ unitId: 'ex1', unitType: 'EXTRA' })
    expect(screen.getByRole('dialog', { name: 'Queso' }).getAttribute('data-release')).toBe('yes')
  })

  it('sin inventory.approve no se ofrece liberar anomalías (aunque tenga update)', () => {
    canUpdate = true
    render(<CommitmentsLocatorButton count={2} name='Queso' unitId='ex1' unitType='EXTRA' />)
    fireEvent.click(screen.getByRole('button', { name: '2 en pedidos' }))
    expect(screen.getByRole('dialog', { name: 'Queso' }).getAttribute('data-release')).toBe('no')
  })
  it('abre el pedido exacto en el POS con permiso de venta', () => {
    canSell = true
    render(<CommitmentsLocatorButton count={2} name='Queso' unitId='ex1' />)
    fireEvent.click(screen.getByRole('button', { name: '2 en pedidos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abrir pedido' }))
    expect(setPendingOrderToOpen).toHaveBeenCalledWith('order-1')
    expect(setSalesOpen).toHaveBeenCalledWith(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

})
