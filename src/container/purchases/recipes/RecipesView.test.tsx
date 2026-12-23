import {
  act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React, { type ReactNode } from 'react'

import { RecipesView } from './index'

/** Quitar la receta se confirma; guardar y quitar envían la versión que vio la persona. */
const mockNotify = jest.fn()
const mockSave = jest.fn()
const mockRemove = jest.fn()
let mockRecipe: { version: number, lines: Array<{ ingredientId: string, ingredientName: string, qty: number }> } | null

jest.mock('next/link', () => ({ __esModule: true, default: ({ children }: { children: ReactNode }) => children }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true, canAny: () => true, ready: true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('../components/PurchaseGuide', () => ({ PurchaseGuide: () => null }))
jest.mock('./useUsesRecipes', () => ({ useUsesRecipes: () => ({ usesRecipes: true }) }))
const mockProducts = [{ pId: 'burger', pName: 'Hamburguesa', manageStock: false }, { pId: 'meat', pName: 'Carne', manageStock: true }]
jest.mock('npm-pkg-hook', () => ({
  useInventoryValuations: () => ({ items: [] }),
  useProductRecipe: (id: string | null) => ({ recipe: id ? mockRecipe : null, loading: false }),
  useProductRecipeMutations: () => ({ saveProductRecipe: mockSave, removeProductRecipe: mockRemove, saving: false }),
  useProductsFood: () => [mockProducts, { loading: false }]
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ children, show, onConfirm, onCancel, confirm, cancel }: { children: ReactNode, show: boolean, onConfirm: () => void, onCancel: () => void, confirm: string, cancel: string }) =>
      show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm), h('button', { onClick: onCancel, type: 'button' }, cancel)) : null,
    Button: ({ children, onClick, disabled }: { children: ReactNode, onClick: () => void, disabled: boolean }) => h('button', { disabled, onClick, type: 'button' }, children),
    EmptyData: () => null, getGlobalStyle: () => '', NumberFormat: () => null,
    InputHooks: ({ value, onChange, ...rest }: Record<string, unknown>) => h('input', { 'aria-label': rest['aria-label'], onChange, value }),
    NewSelect: ({ name, value, options, onValueChange }: { name: string, value: string, options: typeof mockProducts, onValueChange: (value: string, option?: unknown) => void }) =>
      h('select', { 'aria-label': name, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value, options.find(item => item.pId === event.target.value)), value },
        h('option', { value: '' }), options.map(item => h('option', { key: item.pId, value: item.pId }, item.pName))),
    Section: ({ children }: { children: ReactNode }) => h('div', null, children),
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[]) => ReactNode }) => h('div', null, renderBody(data, titles)),
    TableCell: ({ children }: { children: ReactNode }) => h('div', null, children),
    Text: ({ children, as = 'p' }: { children: ReactNode, as?: string }) => h(as, null, children)
  }
})

const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
const open = () => {
  const view = render(<RecipesView />)
  fireEvent.change(screen.getByLabelText('recipe-plate'), { target: { value: 'burger' } })
  return view
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRecipe = { version: 4, lines: [{ ingredientId: 'meat', ingredientName: 'Carne', qty: 150 }] }
  mockRemove.mockResolvedValue({ success: true, message: null })
  mockSave.mockResolvedValue({ success: true, message: null })
})

describe('Recetas', () => {
  it('quitar la receta pide confirmar: conservarla no llama al servidor; confirmar envía la versión vista', async () => {
    open()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await click('Quitar receta')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('¿Quitar la receta de Hamburguesa?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('ya no descontará sus insumos')
    await click('Conservar la receta')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(mockRemove).not.toHaveBeenCalled()

    await click('Quitar receta')
    const buttons = screen.getAllByRole('button', { name: 'Quitar receta' })
    await act(async () => { fireEvent.click(buttons[buttons.length - 1]) })
    expect(mockRemove.mock.calls).toEqual([['burger', 4]])
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Receta quitada' }))
  })

  it('si otra persona la cambió, dice por qué no se guardó y muestra la receta nueva', async () => {
    mockSave.mockResolvedValue({ success: false, code: 'RECIPE_CHANGED', message: 'Otra persona cambió esta receta: ahora va en la versión 5.' })
    const { rerender } = open()
    fireEvent.change(screen.getByLabelText('Cantidad del insumo 1'), { target: { value: '200' } })
    await click('Guardar nueva versión')
    expect(mockSave.mock.calls).toEqual([['burger', [{ ingredientId: 'meat', qty: 200 }], 4]])
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo guardar', description: 'Otra persona cambió esta receta: ahora va en la versión 5.' }))
    mockRecipe = { version: 5, lines: [{ ingredientId: 'meat', ingredientName: 'Carne', qty: 180 }] }
    rerender(<RecipesView />)
    await waitFor(() => expect(screen.getByLabelText('Cantidad del insumo 1')).toHaveValue('180'))
  })

  it('la primera receta de un plato se guarda diciendo que no había ninguna', async () => {
    mockRecipe = null
    open()
    await click('+ Agregar insumo')
    fireEvent.change(screen.getByLabelText('recipe-ingredient-0'), { target: { value: 'meat' } })
    fireEvent.change(screen.getByLabelText('Cantidad del insumo 1'), { target: { value: '150' } })
    await click('Guardar receta')
    expect(mockSave.mock.calls).toEqual([['burger', [{ ingredientId: 'meat', qty: 150 }], 0]])
  })
})
