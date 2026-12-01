import {
 fireEvent, render, screen 
} from '@testing-library/react'

import { CommitmentsLocatorButton } from './index'

const hookCalls: Array<{ unitId: string | null, unitType: string }> = []
const releaseAnomalies = jest.fn()
let canUpdate = false
let canApprove = false

jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'store-1' }],
  useInventoryCommitmentLocator: (args: { unitId: string | null, unitType: string }) => {
    hookCalls.push(args)
    return { locator: null, loading: false, error: undefined, refetch: jest.fn(), releaseAnomalies }
  }
}))
jest.mock('pkg-components', () => ({
  CommitmentsLocator: ({ productName, onReleaseAnomalies }: { productName?: string, onReleaseAnomalies?: unknown }) =>
    <div aria-label={productName} data-release={onReleaseAnomalies ? 'yes' : 'no'} role='dialog' />
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: (_module: string, action?: string) => action === 'approve' ? canApprove : canUpdate }) }))

describe('CommitmentsLocatorButton', () => {
  beforeEach(() => { hookCalls.length = 0; canUpdate = false; canApprove = false })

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
})
