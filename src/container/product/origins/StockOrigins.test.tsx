import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
  fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import { GraphQLError } from 'graphql'
import React from 'react'

import { OriginReport } from './OriginReport'
import { lotsText } from './origins'
import {
 GET_INVENTORY_LOTS, GET_INVENTORY_ORIGIN_REPORT, GET_SALE_INVENTORY_LOTS, HOLD_INVENTORY_LOT, WRITE_OFF_INVENTORY_LOT 
} from './queries'
import { SaleOrigins } from './SaleOrigins'
import { StockOrigins } from './StockOrigins'

const mockNotify = jest.fn()
let mockAllowed = true
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => mockAllowed }) }))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('npm-pkg-hook', () => ({ useDateFormat: () => ({ formatLongDate: (value: string) => value.slice(0, 10) }) }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ children, onConfirm, confirm, confirmDisabled, disabled, title }: { children: unknown, onConfirm: () => void, confirm: string, confirmDisabled: boolean, disabled: boolean, title: string }) =>
      h('div', { 'aria-label': title, role: 'dialog' }, children, h('button', { disabled: disabled || confirmDisabled, onClick: onConfirm, type: 'button' }, confirm)),
    InputHooks: ({ value, onChange, title, errorMessage }: { value: string, onChange: () => void, title: string, errorMessage?: string }) => h('label', null, title, h('input', { onChange, value }), errorMessage),
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[]) => unknown }) => h('div', null, renderBody(data, titles))
  }
})

const lot = (over: Record<string, unknown>) => ({
  id: 'l1', origin: 'PRODUCTION', group: 'OWN', qtyInitial: 10, qtyOnHand: 10, blockedQty: 0, blockReason: null, reservedQty: 0, availableQty: 10, unitCost: null, costStatus: 'UNKNOWN',
  lotCode: null, expiresAt: null, expired: false, receivedAt: '2026-12-20T15:00:00.000Z', supplierName: null, documentLabel: null, ...over
})
const bought = lot({
  id: 'l2', origin: 'PURCHASE', group: 'SUPPLIER', qtyInitial: 5, qtyOnHand: 5, blockedQty: 2, blockReason: 'Golpeadas', unitCost: '1000.00', costStatus: 'PENDING',
  lotCode: 'L-01', expiresAt: '2026-12-01', expired: true, supplierName: 'Andina', documentLabel: 'Recepción 7'
})
const view = (over: Record<string, unknown> = {}) => ({ ready: true, managed: true, onHand: 15, own: 10, supplier: 5, other: 0, blocked: 2, reserved: 1, hasMore: false, lots: [lot({}), bought], ...over })
const lots = (over?: Record<string, unknown>): MockedResponse => ({
  request: { query: GET_INVENTORY_LOTS, variables: { unitType: 'PRODUCT', unitId: 'p1', includeEmpty: false } }, result: { data: { inventoryLots: view(over) } }, maxUsageCount: 5
})
const show = (ui: React.ReactElement, mocks: MockedResponse[]) => render(<MockedProvider addTypename={false} mocks={mocks}>{ui}</MockedProvider>)

beforeEach(() => { mockNotify.mockReset(); mockAllowed = true })

describe('Procedencia de las existencias', () => {
  it('separa propias y compradas, con proveedor, documento, lote, costo y avisos', async () => {
    show(<StockOrigins unitId='p1' />, [lots()])
    expect(await screen.findByText('15 unidades en total')).toBeInTheDocument()
    expect(screen.getByText('preparadas por ti', { exact: false })).toHaveTextContent('10 preparadas por ti')
    expect(screen.getByText('Comprado a Andina')).toBeInTheDocument()
    expect(screen.getByText(/Recepción 7 · Lote L-01/)).toBeInTheDocument()
    expect(screen.getByText(/Entró a .*1\.?000.* cada una \(falta la factura\)/)).toBeInTheDocument()
    expect(screen.getByText('Sin costo registrado')).toBeInTheDocument()
    expect(screen.getByText('Vencido')).toBeInTheDocument()
    expect(screen.getByText('2 unidades apartadas de la venta · 1 unidad en cuentas abiertas')).toBeInTheDocument()
  })

  it.each([['sin la migración', { ready: false }], ['sin control de inventario', { managed: false }]])('no muestra nada %s', async (_, over) => {
    const { container } = show(<StockOrigins unitId='p1' />, [lots(over)])
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(screen.queryByText('De dónde vienen tus unidades')).toBeNull()
  })

  it('un servidor que no conoce la consulta no rompe la pantalla; sin conexión se puede reintentar', async () => {
    const request = lots().request
    const old = show(<StockOrigins unitId='p1' />, [{ request, result: { errors: [new GraphQLError('Cannot query field')] } }])
    await new Promise(resolve => { setTimeout(resolve, 30) })
    expect(old.container).toBeEmptyDOMElement()
    old.unmount()
    show(<StockOrigins unitId='p1' />, [{ request, error: new Error('red') }, lots()])
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('15 unidades en total')).toBeInTheDocument()
  })

  it('da de baja del lote elegido con el total final y avisa la nueva existencia', async () => {
    const onChanged = jest.fn()
    show(<StockOrigins onChanged={onChanged} unitId='p1' />, [lots(), {
      request: { query: WRITE_OFF_INVENTORY_LOT, variables: { input: { unitType: 'PRODUCT', unitId: 'p1', targetStock: 12, expectedStock: 15, reason: 'Golpeadas', lotId: 'l2' } } },
      result: { data: { adjustInventoryStock: { success: true, message: 'ok', code: null, stock: 12 } } }
    }])
    fireEvent.click((await screen.findAllByRole('button', { name: 'Dar de baja' }))[1])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Unidades a dar de baja/), { target: { value: '9' } })
    expect(within(dialog).getByRole('button', { name: 'Dar de baja' })).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText(/Unidades a dar de baja/), { target: { value: '3' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar de baja' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(12))
  })

  it('si las existencias cambiaron, no cierra: relee, avisa y confirma con lo escrito y el total nuevo', async () => {
    const onChanged = jest.fn()
    const attempt = (onHand: number, answer: Record<string, unknown>): MockedResponse => ({
      request: { query: WRITE_OFF_INVENTORY_LOT, variables: { input: { unitType: 'PRODUCT', unitId: 'p1', targetStock: onHand - 3, expectedStock: onHand, reason: 'Golpeadas', lotId: 'l2' } } },
      result: { data: { adjustInventoryStock: { success: false, message: '', code: null, stock: null, ...answer } } }
    })
    show(<StockOrigins onChanged={onChanged} unitId='p1' />, [
      { ...lots(), maxUsageCount: 1 },
      attempt(15, { code: 'INVENTORY_STOCK_CHANGED', message: 'Las existencias cambiaron: ahora hay 25' }),
      { ...lots({ onHand: 25 }), maxUsageCount: 5 },
      attempt(25, { success: true, message: 'ok', stock: 22 })
    ])
    fireEvent.click((await screen.findAllByRole('button', { name: 'Dar de baja' }))[1])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Unidades a dar de baja/), { target: { value: '3' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar de baja' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('ahora hay 25')
    expect(within(dialog).getByLabelText(/Unidades a dar de baja/)).toHaveValue('3')
    expect(onChanged).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar de baja' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(22))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('apartar: si otra persona ya cambió lo apartado, no la pisa; relee, avisa y el siguiente intento parte de lo que hay', async () => {
    const attempt = (expectedBlocked: number, answer: Record<string, unknown>): MockedResponse => ({
      request: { query: HOLD_INVENTORY_LOT, variables: { input: { lotId: 'l2', blockedQty: 4, expectedBlocked, reason: 'Golpeadas' } } },
      result: { data: { holdInventoryLot: { success: false, message: '', code: null, blockedQty: null, ...answer } } }
    })
    show(<StockOrigins unitId='p1' />, [
      { ...lots(), maxUsageCount: 1 },
      attempt(2, { code: 'INVENTORY_LOT_CHANGED', message: 'Otra persona cambió lo apartado: ahora hay 3', blockedQty: 3 }),
      { ...lots({ blocked: 3, lots: [lot({}), { ...bought, blockedQty: 3 }] }), maxUsageCount: 5 },
      attempt(3, { success: true, message: 'ok', blockedQty: 4 })
    ])
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar apartadas' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Unidades apartadas/), { target: { value: '4' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('ahora hay 3')
    expect(within(dialog).getByLabelText(/Unidades apartadas/)).toHaveValue('4')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mockNotify).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Listo' }))
  })

  it('si al releer la entrada ya se agotó, lo dice y no deja confirmar', async () => {
    show(<StockOrigins unitId='p1' />, [
      { ...lots(), maxUsageCount: 1 },
      {
        request: { query: WRITE_OFF_INVENTORY_LOT, variables: { input: { unitType: 'PRODUCT', unitId: 'p1', targetStock: 13, expectedStock: 15, reason: 'Golpeadas', lotId: 'l2' } } },
        result: { data: { adjustInventoryStock: { success: false, message: 'Cambiaron', code: 'INVENTORY_STOCK_CHANGED', stock: null } } }
      },
      lots({ onHand: 10, lots: [lot({})] })
    ])
    fireEvent.click((await screen.findAllByRole('button', { name: 'Dar de baja' }))[1])
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dar de baja' }))
    expect(await within(dialog).findByText(/Ya no quedan unidades de esta entrada/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Dar de baja' })).toBeDisabled()
  })

  it('al llegar a 0 existencias relee; al montar consulta una sola vez', async () => {
    let reads = 0
    const counted = { ...lots(), result: () => { reads++; return { data: { inventoryLots: view() } } } }
    const ui = (stock: number) => <MockedProvider addTypename={false} mocks={[counted]}><StockOrigins refreshKey={stock} unitId='p1' /></MockedProvider>
    const { rerender } = render(ui(1))
    await screen.findByText('15 unidades en total')
    expect(reads).toBe(1)
    rerender(ui(0))
    await waitFor(() => expect(reads).toBe(2))
  })

  it('apartar exige motivo; el rechazo del servidor se muestra y no cierra', async () => {
    show(<StockOrigins unitId='p1' />, [lots(), {
      request: { query: HOLD_INVENTORY_LOT, variables: { input: { lotId: 'l1', blockedQty: 4, expectedBlocked: 0, reason: 'Golpeadas' } } },
      result: { data: { holdInventoryLot: { success: false, message: 'Hay cuentas abiertas', code: 'X', blockedQty: null } } }
    }])
    fireEvent.click(await screen.findByRole('button', { name: 'Apartar de la venta' }))
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Unidades apartadas/), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: '  ' } })
    expect(screen.getByLabelText(/Motivo/).closest('label')).toHaveTextContent('Escribe el motivo')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'Golpeadas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Hay cuentas abiertas' })))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it.each([['reducir', 1], ['quitar', 0]])('%s lo apartado exige un motivo nuevo, con el aviso junto al campo', async (_, blockedQty) => {
    const onChanged = jest.fn()
    show(<StockOrigins onChanged={onChanged} unitId='p1' />, [lots(), {
      request: { query: HOLD_INVENTORY_LOT, variables: { input: { lotId: 'l2', blockedQty, expectedBlocked: 2, reason: 'Revisadas' } } },
      result: { data: { holdInventoryLot: { success: true, message: 'ok', code: null, blockedQty } } }
    }])
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar apartadas' }))
    fireEvent.change(screen.getByLabelText(/Unidades apartadas/), { target: { value: String(blockedQty) } })
    const reason = screen.getByLabelText(/Motivo/)
    expect(reason).toHaveValue('')
    expect(reason.closest('label')).toHaveTextContent('Escribe por qué vuelven a la venta')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    fireEvent.change(reason, { target: { value: 'Revisadas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Listo' }))
  })

  it('el motivo escrito para apartar no pasa a liberar, ni al revés', async () => {
    show(<StockOrigins unitId='p1' />, [lots()])
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar apartadas' }))
    const units = (value: string) => fireEvent.change(screen.getByLabelText(/Unidades apartadas/), { target: { value } })
    const reason = screen.getByLabelText(/Motivo/)
    expect(reason).toHaveValue('Golpeadas')
    units('4')
    expect(reason).toHaveValue('Golpeadas')
    fireEvent.change(reason, { target: { value: 'Mojadas' } })
    units('1')
    expect(reason).toHaveValue('')
    fireEvent.change(reason, { target: { value: 'Revisadas' } })
    units('')
    units('0')
    expect(reason).toHaveValue('Revisadas')
    units('3')
    expect(reason).toHaveValue('Golpeadas')
  })

  it('sin nada apartado, 0 no es una cantidad válida', async () => {
    show(<StockOrigins unitId='p1' />, [lots()])
    fireEvent.click(await screen.findByRole('button', { name: 'Apartar de la venta' }))
    fireEvent.change(screen.getByLabelText(/Unidades apartadas/), { target: { value: '0' } })
    expect(screen.getByText(/Escribe un número entre 1 y 10/)).toBeInTheDocument()
  })

  it('sin permiso no ofrece acciones', async () => {
    mockAllowed = false
    show(<StockOrigins unitId='p1' />, [lots()])
    await screen.findByText('15 unidades en total')
    expect(screen.queryByRole('button', { name: /Dar de baja|Apartar|apartadas/ })).toBeNull()
  })
})

describe('Procedencia en la venta y en el reporte', () => {
  const use = { lotId: 'l2', origin: 'PURCHASE' as const, group: 'SUPPLIER', qty: 2, lotCode: null, receivedAt: '2026-12-20T15:00:00.000Z', supplierName: 'Andina' }

  it('resume los lotes en una línea', () => {
    expect(lotsText([{ ...use, lotId: 'l1', origin: 'PRODUCTION', qty: -10, supplierName: null }, { ...use, qty: -2 }])).toBe('10 preparado por ti · 2 de Andina')
    expect(lotsText([{ ...use, supplierName: null }])).toBe('2 comprado a un proveedor')
  })

  it('muestra de dónde salió cada producto y omite lo devuelto por completo', async () => {
    show(<SaleOrigins saleReference='V1' />, [{
      request: { query: GET_SALE_INVENTORY_LOTS, variables: { saleReference: 'V1' } },
      result: { data: { saleInventoryLots: [{ unitType: 'PRODUCT', unitId: 'p1', name: 'Gaseosa', lots: [use] }, { unitType: 'PRODUCT', unitId: 'p2', name: 'Pan', lots: [{ ...use, qty: 0 }] }] } }
    }])
    expect(await screen.findByText('Gaseosa')).toBeInTheDocument()
    expect(screen.getByText('2 de Andina')).toBeInTheDocument()
    expect(screen.queryByText('Pan')).toBeNull()
  })

  it('el reporte no inventa un costo cuando falta', async () => {
    const row = { key: 'a', origin: 'PRODUCTION', group: 'OWN', supplierName: null, entered: 10, sold: 4, otherOut: 0, onHand: 6, blocked: 0, soldCost: null, soldWithoutCost: 4 }
    show(<OriginReport />, [{
      request: { query: GET_INVENTORY_ORIGIN_REPORT }, variableMatcher: () => true,
      result: { data: { inventoryOriginReport: { ready: true, rows: [row, { ...row, key: 'b', origin: 'PURCHASE', supplierName: 'Andina', soldCost: '4000.00', soldWithoutCost: 0 }] } } }
    }])
    expect(await screen.findByText('Falta el costo de 4')).toBeInTheDocument()
    expect(screen.getByText('Comprado a Andina')).toBeInTheDocument()
    expect(screen.getByText(/4\.?000/)).toBeInTheDocument()
  })
})
