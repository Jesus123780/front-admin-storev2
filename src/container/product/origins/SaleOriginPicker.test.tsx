import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { OriginProfitability } from './OriginProfitability'
import { GET_INVENTORY_LOTS, GET_PRODUCT_ORIGIN_PROFITABILITY } from './queries'
import { SaleOriginPicker } from './SaleOriginPicker'

let mockAllowed = true
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => mockAllowed }) }))
jest.mock('npm-pkg-hook', () => ({ useDateFormat: () => ({ formatLongDate: (value: string) => value.slice(0, 10) }) }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ children, onConfirm, confirm, disabled, title }: { children: unknown, onConfirm: () => void, confirm: string, disabled: boolean, title: string }) =>
      h('div', { 'aria-label': title, role: 'dialog' }, children, h('button', { disabled, onClick: onConfirm, type: 'button' }, confirm)),
    NewSelect: ({ options, value, onChange, ariaLabel }: { options: Array<{ value: string, label: string }>, value: string, ariaLabel: string, onChange: (event: unknown) => void }) =>
      h('select', { 'aria-label': ariaLabel, onChange: (event: { target: { value: string } }) => onChange({ target: { value: event.target.value, raw: options.find(option => option.value === event.target.value) ?? null } }), value },
        h('option', { value: '' }, 'La más antigua'), options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[]) => unknown }) => h('div', null, renderBody(data, titles))
  }
})

const lot = (id: string, origin: string, availableQty: number, over: Record<string, unknown> = {}) => ({
  id, origin, group: 'OWN', qtyInitial: 10, qtyOnHand: 10, blockedQty: 0, blockReason: null, reservedQty: 0, availableQty, unitCost: null, costStatus: null,
  lotCode: null, expiresAt: null, expired: false, receivedAt: '2026-12-20T15:00:00.000Z', supplierId: null, supplierName: null, documentLabel: null, ...over
})
const andina = { supplierId: 's1', supplierName: 'Andina' }
const LOTS = [lot('own', 'PRODUCTION', 10), lot('a', 'PURCHASE', 3, andina), lot('b', 'PURCHASE', 2, { ...andina, lotCode: 'L-02' }), lot('old', 'LEGACY', 0)]
const answer = (over: Record<string, unknown> = {}): MockedResponse => ({
  request: { query: GET_INVENTORY_LOTS, variables: { unitType: 'PRODUCT', unitId: 'p1', includeEmpty: false } },
  result: { data: { inventoryLots: { ready: true, managed: true, onHand: 15, own: 10, supplier: 5, other: 0, blocked: 0, reserved: 0, hasMore: false, lots: LOTS, ...over } } }
})
const open = (line: Record<string, unknown> = {}, mock = answer()) => {
  const [onSelect, onClose] = [jest.fn(), jest.fn()]
  render(<MockedProvider addTypename={false} mocks={[mock]}><SaleOriginPicker line={{ pId: 'p1', pName: 'Pan', ProQuantity: 3, ...line }} onClose={onClose} onSelect={onSelect} /></MockedProvider>)
  return { onSelect, onClose }
}

describe('Elegir el origen al vender', () => {
  beforeEach(() => { mockAllowed = true })

  it('sin tocar nada queda en automático', async () => {
    const { onSelect, onClose } = open()
    expect(await screen.findByRole('radio', { name: /Automático/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(onSelect).toHaveBeenCalledWith({ pId: 'p1', stockOrigin: null, stockOriginLabel: null })
    expect(onClose).toHaveBeenCalled()
  })

  it('agrupa por proveedor y deja elegir una entrada concreta', async () => {
    const { onSelect } = open({ ProQuantity: 2 })
    fireEvent.click(await screen.findByRole('radio', { name: /Comprado a Andina/ }))
    expect(screen.getByText('5 unidades disponibles')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Entrada concreta' }), { target: { value: 'LOT:b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(onSelect).toHaveBeenCalledWith({ pId: 'p1', stockOrigin: 'LOT:b', stockOriginLabel: 'Comprado a Andina, 2026-12-20 · lote L-02' })
  })

  it('no deja aplicar un origen que no cubre la línea ni elegir uno sin unidades', async () => {
    open({ ProQuantity: 6 })
    fireEvent.click(await screen.findByRole('radio', { name: /Comprado a Andina/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('solo quedan 5 unidades y la línea lleva 6')
    expect(screen.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: /Otras existencias/ })).toBeDisabled()
  })

  it('recuerda lo elegido en la línea, también una entrada concreta', async () => {
    open({ ProQuantity: 1, stockOrigin: 'LOT:a' })
    expect(await screen.findByRole('radio', { name: /Comprado a Andina/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('combobox', { name: 'Entrada concreta' })).toHaveValue('LOT:a')
  })

  it('sin existencias propias lo dice y no cambia la línea', async () => {
    const { onSelect, onClose } = open({}, answer({ managed: false, lots: [] }))
    expect(await screen.findByText(/no lleva existencias propias/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Rentabilidad por origen', () => {
  const row = { key: 'PRODUCTION|', origin: 'PRODUCTION', supplierName: null, units: 10, unknownCostUnits: 0, provisional: false, revenueExTax: 80000, cost: 30000, profit: 50000, marginPct: 62.5 }
  const mock = (over: Record<string, unknown> = {}): MockedResponse => ({
    request: { query: GET_PRODUCT_ORIGIN_PROFITABILITY, variables: { productId: 'p1' } },
    result: { data: { getProductOriginProfitability: {
      ready: true, untracedSales: 2, untracedRevenue: 16000, accountingProfit: 56000, analyticProfit: 60000,
      rows: [row, { ...row, key: 'PURCHASE|s1', origin: 'PURCHASE', supplierName: 'Andina', units: 2, unknownCostUnits: 2, cost: null, profit: null, marginPct: null }], ...over
    } } }
  })
  const show = (mocks: MockedResponse[]) => render(<MockedProvider addTypename={false} mocks={mocks}><OriginProfitability productId='p1' /></MockedProvider>)
  beforeEach(() => { mockAllowed = true })

  it('compara las mismas ventas con costo promedio, dice qué cuenta y no inventa un costo', async () => {
    show([mock()])
    expect(await screen.findByText('Preparado por ti')).toBeInTheDocument()
    expect(screen.getByText(/50\.000.*62\.5 %/)).toBeInTheDocument()
    expect(screen.getByText('Falta el costo de 2')).toBeInTheDocument()
    expect(screen.getByText(/ganaste.*60\.000.*Con el costo promedio, esas mismas ventas dejan.*56\.000.*menos lo devuelto hasta hoy, sin complementos.*No incluye 2 ventas/)).toBeInTheDocument()
    expect(screen.queryByText(/contabilidad/i)).toBeNull()
  })

  it('sin comparación posible también dice qué cuenta y no lo llama contabilidad', async () => {
    show([mock({ analyticProfit: null, accountingProfit: 56000 })])
    expect(await screen.findByText(/tus reportes de ganancia usan el costo promedio.*menos lo devuelto hasta hoy, sin complementos/)).toBeInTheDocument()
    expect(screen.queryByText(/contabilidad|56\.000/i)).toBeNull()
  })

  it('ventas sin origen que no suman ingresos se leen sin un $0 suelto', async () => {
    show([mock({ untracedSales: 1, untracedRevenue: 0, analyticProfit: null })])
    expect(await screen.findByText(/No incluye 1 venta sin origen conocido, que no suma ingresos\.$/)).toBeInTheDocument()
  })

  it('al cambiar las existencias, también a 0, relee; al montar consulta una vez', async () => {
    let reads = 0
    const counted = { ...mock(), result: () => { reads++; return mock().result as never }, maxUsageCount: 5 }
    const ui = (stock: number) => <MockedProvider addTypename={false} mocks={[counted]}><OriginProfitability productId='p1' refreshKey={stock} /></MockedProvider>
    const { rerender } = render(ui(5))
    await screen.findByText('Preparado por ti')
    expect(reads).toBe(1)
    rerender(ui(0))
    await waitFor(() => expect(reads).toBe(2))
  })

  it('sin permiso no consulta y sin migración no aparece', async () => {
    mockAllowed = false
    const { container, unmount } = show([mock()])
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(container).toBeEmptyDOMElement()
    unmount()
    mockAllowed = true
    const other = show([mock({ ready: false, rows: [] })])
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(other.container).toBeEmptyDOMElement()
  })
})
