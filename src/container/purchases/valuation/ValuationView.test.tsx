import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import { CatalogImagesProvider } from 'pkg-components/stories/molecules/HoverGallery'
import React from 'react'

import { InventoryValuationView } from './index'

const mockOpen = jest.fn()
const mockRefetch = jest.fn(async () => undefined)
const mockNotify = jest.fn()
let mockKeys = 0

const mockProducts = {
  productFoodsAll: {
    data: [
      { pId: 'p1', pName: 'Harina', pCode: 'GEN-1', ProBarCode: '7701', carProId: 'c1', manageStock: true, minStock: 1, maxStock: 9 },
      { pId: 'p2', pName: 'Azúcar', carProId: null, manageStock: false }
    ]
  }
}
const mockCategories = { catProductsAll: [{ carProId: 'c1', pName: 'Granos' }] }
type QueryResult = { data?: typeof mockProducts, previousData?: typeof mockProducts, loading: boolean, error?: Error }
let mockProductsResult: QueryResult
let mockCategoriesData: typeof mockCategories | undefined
let mockDenied: string[] = []
let mockOpened: string[] = []
const mockProductQuery = jest.fn()

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useQuery: (query: { definitions: Array<{ name?: { value: string } }> }, options: { skip?: boolean, variables?: unknown }) => {
    if (query.definitions[0].name?.value === 'valuationProducts') {
      mockProductQuery(options.variables)
      return mockProductsResult
    }
    return { data: options.skip ? undefined : mockCategoriesData, loading: false }
  }
}))
jest.mock('next/image', () => ({ __esModule: true, default: () => null }))
jest.mock('../../product/list/ProductActions', () => ({
  BarcodeZoomModal: ({ product }: { product: { pName: string } | null }) => (product ? `zoom:${product.pName}` : null),
  formatCount: String
}))
jest.mock('../../product/list/ProductCode', () => ({
  ProductCode: ({ barcode, sku, name, onExpand }: { barcode?: string, sku?: string, name: string, onExpand: (origin: null) => void }) => (
    <button onClick={() => onExpand(null)} type='button'>{`código ${name} ${barcode ?? '-'} ${sku ?? '-'}`}</button>
  )
}))
jest.mock('../../product/list/useLowStockThreshold', () => ({ useLowStockThreshold: () => 5 }))
jest.mock('@/components/CommitmentsLocatorButton', () => ({ CommitmentsLocatorButton: () => null }))
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  // Como el servidor: solo responde por las unidades pedidas.
  useInventoryValuations: (units: Array<{ unitType: string, unitId: string }>) => ({
    items: units.map(unit => ({
      ...unit, qtyOnHand: unit.unitId === 'p1' ? 4 : 2, value: null, averageCost: null, costSource: 'PROVISIONAL', opened: mockOpened.includes(unit.unitId)
    })),
    loading: false,
    refetch: mockRefetch
  }),
  useGoodsReceiptMutations: () => ({ openInventoryValuation: mockOpen, saving: false })
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !mockDenied.includes(name) }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('../components/PurchaseGuide', () => ({ PurchaseGuide: () => null }))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onConfirm, confirm }: { show: boolean, children: unknown, onConfirm: () => void, confirm: string }) => (show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm)) : null),
    InputHooks: ({ value, disabled, onChange, 'aria-label': label, title }: { value: string, disabled: boolean, onChange: () => void, 'aria-label'?: string, title?: string }) => h('input', { 'aria-label': label ?? title, value, disabled, onChange }),
    SearchBar: ({ value, handleSubmit, handleChange, ariaLabel }: { value: string, handleSubmit: (value: string) => void, handleChange: (value: string) => void, ariaLabel: string }) => h('input', { 'aria-label': ariaLabel, value, onChange: (event: { target: { value: string } }) => { handleChange(event.target.value); handleSubmit(event.target.value) } }),
    StockLevel: ({ stock, minStock, maxStock }: { stock: number, minStock: number, maxStock: number }) => h('span', null, `barra ${stock}/${minStock}/${maxStock}`),
    Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => unknown }) => h('div', null, renderBody(data, titles, 0))
  }
})

const register = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar costos' })) })
  // El aviso de que no se puede corregir aparece antes de confirmar.
  expect(screen.getByText(/Es definitivo: después de registrarlo/)).toBeInTheDocument()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, registrar' })) })
}

beforeEach(() => {
  mockOpen.mockReset(); mockRefetch.mockClear(); mockNotify.mockClear(); mockProductQuery.mockClear()
  mockKeys = 0; mockDenied = []; mockOpened = []
  mockProductsResult = { data: mockProducts, loading: false }
  mockCategoriesData = mockCategories
})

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

describe('Valoración del inventario: listado', () => {
  it('muestra código, categoría y barra con las unidades físicas valoradas', () => {
    render(<InventoryValuationView />)
    expect(screen.getByText('código Harina 7701 GEN-1')).toBeInTheDocument()
    expect(screen.getByText('Granos')).toBeInTheDocument()
    expect(screen.getByText('Sin categoría')).toBeInTheDocument()
    expect(screen.getByText('barra 4/1/9')).toBeInTheDocument()
    // Sin control de stock pero con unidades por valorar: la cantidad sigue a la vista.
    expect(screen.getByText('barra 2/5/10')).toBeInTheDocument()
  })

  it('amplía el código de barras del producto elegido', () => {
    render(<InventoryValuationView />)
    fireEvent.click(screen.getByText('código Harina 7701 GEN-1'))
    expect(screen.getByText(/zoom:Harina/)).toBeInTheDocument()
  })

  it('sin permiso de categorías no afirma «Sin categoría»', () => {
    mockDenied = ['catProductsAll']
    render(<InventoryValuationView />)
    expect(screen.getByText('código Harina 7701 GEN-1')).toBeInTheDocument()
    expect(screen.queryByText('Sin categoría')).toBeNull()
    expect(screen.queryByText('Granos')).toBeNull()
  })

  it('mientras las categorías no llegan tampoco afirma «Sin categoría»', () => {
    mockCategoriesData = undefined
    render(<InventoryValuationView />)
    expect(screen.queryByText('Sin categoría')).toBeNull()
  })

  it('la pista del costo pide el valor por unidad, no el total de la compra', () => {
    render(<InventoryValuationView />)
    expect(screen.getByText('Por unidad · 4 uds. sin costo')).toBeInTheDocument()
  })

  it('solo las filas donde se digita el costo quedan sin galería', async () => {
    jest.useFakeTimers()
    mockOpened = ['p2']
    mockProductsResult = { data: { productFoodsAll: { data: mockProducts.productFoodsAll.data.map(row => ({ ...row, ProImage: `${row.pId}.png` })) } } as typeof mockProducts, loading: false }
    const loader = jest.fn(async () => [])
    render(<CatalogImagesProvider loader={loader}><InventoryValuationView /></CatalogImagesProvider>)
    for (const name of ['Harina', 'Azúcar']) {
      let node: Element | null = screen.getByText(name)
      while (node && node !== document.body) { fireEvent.pointerEnter(node); node = node.parentElement }
    }
    await act(async () => { await jest.advanceTimersByTimeAsync(200) })
    jest.useRealTimers()
    expect(loader.mock.calls).toEqual([['PRODUCT', 'p2']])
  })

  it('busca en el servidor con el texto escrito', () => {
    render(<InventoryValuationView />)
    expect(mockProductQuery).toHaveBeenLastCalledWith({ search: null, max: 50 })
    fireEvent.change(screen.getByLabelText('Buscar producto'), { target: { value: 'har' } })
    expect(mockProductQuery).toHaveBeenLastCalledWith({ search: 'har', max: 50 })
  })

  it('el filtro de estado deja solo los productos de ese estado', () => {
    mockOpened = ['p2']
    render(<InventoryValuationView />)
    fireEvent.click(screen.getByRole('radio', { name: 'Costo provisional 1' }))
    expect(screen.getByText(/^código Azúcar/)).toBeInTheDocument()
    expect(screen.queryByText(/^código Harina/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Sin costo 1' }))
    expect(screen.getByText(/^código Harina/)).toBeInTheDocument()
    expect(screen.queryByText(/^código Azúcar/)).toBeNull()
  })

  it('mientras llega otra búsqueda conserva la lista anterior', () => {
    mockProductsResult = { previousData: mockProducts, loading: true }
    render(<InventoryValuationView />)
    expect(screen.getByText(/^código Harina/)).toBeInTheDocument()
  })

  it('si la búsqueda falla muestra el error, sin la lista anterior ni «No hay productos»', () => {
    mockProductsResult = { previousData: mockProducts, loading: false, error: new Error('Servidor no disponible') }
    render(<InventoryValuationView />)
    expect(screen.getByRole('alert')).toHaveTextContent('Servidor no disponible')
    expect(screen.queryByText(/^código Harina/)).toBeNull()
    expect(screen.queryByText('No hay productos para valorar')).toBeNull()
  })
})
