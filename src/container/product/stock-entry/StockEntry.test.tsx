import {
 act, fireEvent, render, screen, within 
} from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import { StockEntry } from './StockEntry'

const push = jest.fn()
const register = jest.fn()
const editProduct = jest.fn()
const refetch = jest.fn(async () => undefined)
let entry: Record<string, unknown> | null = null
let loading = false
let denied: string[] = []

jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !denied.includes(name), storeId: 'store-1' }) }))
jest.mock('npm-pkg-hook', () => ({
  useUser: () => [{ id: 'user-1' }],
  useEditProduct: () => [editProduct],
  useInventoryEntryContext: () => ({ context: entry, loading, refetch }),
  useRegisterInventoryEntry: () => [register, { loading: false }]
}))
jest.mock('../../purchases/components/MissingCost', () => ({
  MissingCost: ({ unit, onSettled }: { unit: { units: number }, onSettled: () => void }) => <button onClick={onSettled} type='button'>{`costo de ${unit.units}`}</button>
}))
jest.mock('pkg-components', () => ({
  formatExactMoney: (value: string) => `$ ${value}`,
  Button: ({ children, onClick }: { children: React.ReactNode, onClick: () => void }) => <button onClick={onClick} type='button'>{children}</button>,
  Text: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  OptionCards: ({ label, options, onChange }: { label: string, options: Array<{ value: string, title: string }>, onChange: (value: string) => void }) => (
    <fieldset><legend>{label}</legend>{options.map(option => <button key={option.value} onClick={() => { onChange(option.value) }} type='button'>{option.title}</button>)}</fieldset>
  ),
  StockEntryPanel: ({ origins, defaultOrigin, onConfirm, onOriginAction }: { origins: Array<{ id: string }>, defaultOrigin: string | null, onConfirm: (units: number, details: unknown) => void, onOriginAction: (id: string) => void }) => (
    <div data-default={defaultOrigin ?? ''} data-testid='panel'>
      {origins.map(origin => origin.id).join(',')}
      <button onClick={() => { onConfirm(2, { origin: 'COUNT', unitCost: null, note: 'Conteo' }) }} type='button'>confirmar</button>
      <button onClick={() => { onOriginAction('PURCHASE') }} type='button'>comprar</button>
      <button onClick={() => { onOriginAction('REFUND') }} type='button'>devolver</button>
    </div>
  )
}))

const notify = jest.fn()
const view = (props: Partial<React.ComponentProps<typeof StockEntry>> = {}) => render(
  <Context.Provider value={{ sendNotification: notify } as never}><StockEntry name='Pepsi' unitId='p-1' {...props} /></Context.Provider>
)
const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  entry = { stock: 11, averageCost: '2100.00', uncostedUnits: 0, supplyType: null, hasRecipe: false }
  loading = false
  denied = []
})

describe('StockEntry', () => {
  it('sin tipo lo pregunta y lo guarda; el panel sigue disponible', async () => {
    editProduct.mockResolvedValue({ data: { editProductFoods: { success: true } } })
    view()
    expect(screen.getByTestId('panel')).toHaveAttribute('data-default', '')
    await click('Preparado')
    expect(editProduct).toHaveBeenCalledWith({ variables: { input: { pId: 'p-1', supplyType: 'PREPARED' } } })
    expect(refetch).toHaveBeenCalled()
  })

  it('no pregunta el tipo a un complemento ni cuando ya se conoce', () => {
    const { unmount } = view({ unitType: 'EXTRA' })
    expect(screen.queryByText('¿Cómo consigues este producto?')).toBeNull()
    unmount()
    entry = { ...entry, supplyType: 'PREPARED' }
    view()
    expect(screen.queryByText('¿Cómo consigues este producto?')).toBeNull()
    expect(screen.getByTestId('panel')).toHaveAttribute('data-default', 'PRODUCTION')
  })

  it('registra la entrada con su origen y avisa las existencias del servidor', async () => {
    register.mockResolvedValue({ success: true, message: 'ok', stock: 13 })
    const onApplied = jest.fn()
    view({ onApplied })
    await click('confirmar')
    expect(register).toHaveBeenCalledWith({ unitType: 'PRODUCT', unitId: 'p-1', origin: 'COUNT', units: 2, unitCost: null, note: 'Conteo' })
    expect(onApplied).toHaveBeenCalledWith(13)
  })

  it('un rechazo se muestra, no mueve existencias y vuelve a leer el estado', async () => {
    register.mockResolvedValue({ success: false, message: 'Falta el motivo' })
    const onApplied = jest.fn()
    view({ onApplied })
    await click('confirmar')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Falta el motivo', backgroundColor: 'error' }))
    expect(onApplied).not.toHaveBeenCalled()
    expect(refetch).toHaveBeenCalled()
  })

  it('la compra se abre con la unidad puesta; la devolución, en su pantalla', async () => {
    view()
    await click('comprar')
    expect(JSON.parse(sessionStorage.getItem('supplier-catalog-purchase-prefill:store-1:user-1') ?? '')).toEqual({ flow: 'DIRECT', unit: { unitType: 'PRODUCT', unitId: 'p-1', name: 'Pepsi' } })
    expect(push).toHaveBeenCalledWith('/purchases/invoices?catalog=1')
    await click('devolver')
    expect(push).toHaveBeenLastCalledWith('/finance/refunds')
  })

  it('con unidades sin costo lo pide aquí a quien puede registrarlo y vuelve a leer', async () => {
    entry = { ...entry, averageCost: null, uncostedUnits: 8 }
    const { unmount } = view()
    const title = 'Falta el costo de las 8 unidades que ya tienes'
    expect(screen.getByRole('status')).toHaveTextContent(title)
    expect(within(screen.getByRole('status')).queryByRole('button')).toBeNull()
    expect(within(screen.getByRole('group', { name: title })).getByRole('button', { name: 'costo de 8' })).toBeInTheDocument()
    await click('costo de 8')
    expect(refetch).toHaveBeenCalled()
    unmount()
    denied = ['openInventoryValuation']
    view()
    expect(screen.queryByRole('button', { name: 'costo de 8' })).toBeNull()
  })

  it('error de carga: se puede reintentar; sin permisos: lo dice', async () => {
    entry = null
    const { unmount } = view()
    await click('Reintentar')
    expect(refetch).toHaveBeenCalled()
    unmount()
    entry = { stock: 1, averageCost: null, uncostedUnits: 1, supplyType: null, hasRecipe: false }
    denied = ['registerInventoryEntry', 'registerDirectPurchase', 'requestSaleRefund']
    view()
    expect(screen.getByText(/no tiene permiso/)).toBeInTheDocument()
  })
})
