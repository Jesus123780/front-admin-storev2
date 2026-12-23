import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { InventoryValuationView } from './index'

const mockOpen = jest.fn()
const mockRefetch = jest.fn(async () => undefined)
const mockNotify = jest.fn()
let mockKeys = 0

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useProductsFood: () => [[{ pId: 'p1', pName: 'Harina' }, { pId: 'p2', pName: 'Azúcar' }], { loading: false }],
  useInventoryValuations: () => ({
    items: [
      { unitType: 'PRODUCT', unitId: 'p1', qtyOnHand: 4, value: null, averageCost: null, costSource: 'PROVISIONAL', opened: false },
      { unitType: 'PRODUCT', unitId: 'p2', qtyOnHand: 2, value: null, averageCost: null, costSource: 'PROVISIONAL', opened: false }
    ],
    loading: false,
    refetch: mockRefetch
  }),
  useGoodsReceiptMutations: () => ({ openInventoryValuation: mockOpen, saving: false })
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('../components/PurchaseGuide', () => ({ PurchaseGuide: () => null }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onConfirm, confirm }: { show: boolean, children: unknown, onConfirm: () => void, confirm: string }) => (show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm)) : null),
    InputHooks: ({ value, disabled, onChange, 'aria-label': label, title }: { value: string, disabled: boolean, onChange: () => void, 'aria-label'?: string, title?: string }) => h('input', { 'aria-label': label ?? title, value, disabled, onChange }),
    SearchBar: () => null,
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => unknown }) => h('div', null, renderBody(data, titles, 0))
  }
})

const register = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar costos' })) })
  // El aviso de que no se puede corregir aparece antes de confirmar.
  expect(screen.getByText(/Es definitivo: después de registrarlo/)).toBeInTheDocument()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, registrar' })) })
}

beforeEach(() => { mockOpen.mockReset(); mockRefetch.mockClear(); mockNotify.mockClear(); mockKeys = 0 })

describe('Valoración del inventario: resultado incierto', () => {
  it('tras perder la conexión refresca la lista y reintenta con la misma clave', async () => {
    mockOpen.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, units: 4, code: null, message: null })
    render(<InventoryValuationView />)
    fireEvent.change(screen.getByLabelText('Costo unitario de Harina'), { target: { value: '80' } })
    await register()
    expect(mockRefetch).toHaveBeenCalled()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No sabemos si los costos quedaron registrados' }))
    await register()
    expect(mockOpen.mock.calls[1][0]).toBe(mockOpen.mock.calls[0][0])
    expect(mockOpen.mock.calls[0][1]).toEqual([{ unitType: 'PRODUCT', unitId: 'p1', unitCost: '80' }])
  })

  it('si el servidor respondió con error muestra su mensaje y usa clave nueva', async () => {
    mockOpen.mockRejectedValueOnce(Object.assign(new Error('Sin permiso'), { graphQLErrors: [{ message: 'Sin permiso' }], networkError: null })).mockResolvedValueOnce({ success: true, units: 4, code: null, message: null })
    render(<InventoryValuationView />)
    fireEvent.change(screen.getByLabelText('Costo unitario de Harina'), { target: { value: '80' } })
    await register()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudieron registrar los costos', description: 'Sin permiso' }))
    await register()
    expect(mockOpen.mock.calls[1][0]).not.toBe(mockOpen.mock.calls[0][0])
  })

  it('un conflicto de idempotencia avisa, refresca y usa clave nueva en el siguiente intento', async () => {
    mockOpen.mockResolvedValueOnce({ success: false, code: 'PURCHASE_IDEMPOTENCY_CONFLICT', message: 'idempotency conflict' }).mockResolvedValueOnce({ success: true, units: 2, code: null, message: null })
    render(<InventoryValuationView />)
    fireEvent.change(screen.getByLabelText('Costo unitario de Azúcar'), { target: { value: '50' } })
    await register()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Los costos anteriores pudieron quedar registrados', backgroundColor: 'warning' }))
    expect(mockNotify).not.toHaveBeenCalledWith(expect.objectContaining({ description: 'idempotency conflict' }))
    expect(mockRefetch).toHaveBeenCalled()
    await register()
    expect(mockOpen.mock.calls[1][0]).not.toBe(mockOpen.mock.calls[0][0])
  })
})
