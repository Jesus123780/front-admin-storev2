import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import { GET_INVENTORY_LOTS, WRITE_OFF_INVENTORY_LOT } from '../origins/queries'
import { ExtraEditDialog } from './ExtraEditDialog'

let mockEntryStock: number[] = []
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))
jest.mock('npm-pkg-hook', () => ({ useDateFormat: () => ({ formatLongDate: (value: string) => value.slice(0, 10) }) }))
jest.mock('../../../components/CatalogGallery', () => ({ CatalogGallery: () => null }))
jest.mock('../stock-entry/StockEntry', () => ({
  StockEntry: ({ onApplied }: { onApplied: (stock: number) => void }) => <button onClick={() => { onApplied(mockEntryStock.shift() ?? 0) }} type='button'>entrada</button>
}))

const view = (onHand: number) => ({
  ready: true, managed: true, onHand, own: 0, supplier: onHand, other: 0, blocked: onHand, reserved: 0, hasMore: false,
  lots: onHand === 0
    ? []
    : [{
        id: 'l1', origin: 'PURCHASE', group: 'SUPPLIER', qtyInitial: 4, qtyOnHand: onHand, blockedQty: onHand, blockReason: 'Vencidas', reservedQty: 0, availableQty: 0, unitCost: null, costStatus: null,
        lotCode: null, expiresAt: '2026-12-01', expired: true, receivedAt: '2026-11-20T15:00:00.000Z', supplierName: 'Andina', documentLabel: null
      }]
})
const read = (onHand: number, maxUsageCount: number): MockedResponse => ({
  request: { query: GET_INVENTORY_LOTS, variables: { unitType: 'EXTRA', unitId: 'x1', includeEmpty: false } }, result: { data: { inventoryLots: view(onHand) } }, maxUsageCount
})
const setup = (mocks: MockedResponse[]) => {
  const onClose = jest.fn()
  const onSaved = jest.fn()
  render(<MockedProvider addTypename={false} mocks={mocks}><ExtraEditDialog extra={{ exPid: 'x1', extraName: 'Queso', extraPrice: 1000, manageStock: true, stock: 4 }} onClose={onClose} onSaved={onSaved} pId='p1' /></MockedProvider>)
  return { onClose, onSaved }
}
const openWriteOff = async () => {
  const trigger = await screen.findByRole('button', { name: 'Dar de baja' })
  fireEvent.click(trigger)
  return { trigger, dialog: screen.getByRole('dialog', { name: 'Dar de baja unidades' }) }
}

describe('Existencias por origen de un complemento', () => {
  it('muestra lo vencido, lo da de baja y refresca la existencia del complemento', async () => {
    const { onSaved } = setup([read(4, 1), {
      request: { query: WRITE_OFF_INVENTORY_LOT, variables: { input: { unitType: 'EXTRA', unitId: 'x1', targetStock: 0, expectedStock: 4, reason: 'Vencidas', lotId: 'l1' } } },
      result: { data: { adjustInventoryStock: { success: true, message: 'ok', code: null, stock: 0 } } }
    }, read(0, 5)])
    expect(await screen.findByText('Vencido')).toBeInTheDocument()
    const { dialog } = await openWriteOff()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar de baja' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(await screen.findByText('0 unidades en total')).toBeInTheDocument()
  })

  it('una entrada registrada en el mismo diálogo relee los orígenes', async () => {
    mockEntryStock = [6]
    setup([read(4, 1), read(6, 5)])
    await screen.findByText('4 unidades en total')
    fireEvent.click(screen.getByRole('button', { name: 'entrada' }))
    expect(await screen.findByText('6 unidades en total')).toBeInTheDocument()
  })

  it('el diálogo de baja queda fuera del formulario y encima; Escape cierra solo ese y devuelve el foco', async () => {
    const { onClose } = setup([read(4, 5)])
    const { trigger, dialog } = await openWriteOff()
    expect(dialog.closest('form')).toBeNull()
    const parent = screen.getByRole('dialog', { name: 'Editar complemento' })
    expect(parent).not.toContainElement(dialog)
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.keyUp(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Dar de baja unidades' })).toBeNull())
    expect(trigger).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()
  })
})
