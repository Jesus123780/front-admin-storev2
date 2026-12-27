import { act, fireEvent, render, screen } from '@testing-library/react'
import { CatalogImagesProvider } from 'pkg-components/stories/molecules/HoverGallery'
import type { ReactNode } from 'react'

import type { InventoryProduct } from './inventory'
import { inventoryCells, ProductCell } from './InventoryCells'

jest.mock('next/image', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/CommitmentsLocatorButton', () => ({
  CommitmentsLocatorButton: ({ unitType, label }: { unitType: string, label: string }) => <span data-unit-type={unitType}>{label}</span>
}))
jest.mock('./ProductCode', () => ({ ProductCode: ({ barcode }: { barcode?: string | null }) => <span>code:{barcode ?? 'none'}</span> }))
jest.mock('./ProductActions', () => ({
  DAY_NAMES: ['Domingo', 'Lunes'],
  discountPercent: (price: number, before: number) => (before > price ? Math.round((1 - price / before) * 100) : null),
  FALLBACK_IMAGE: '/fallback.webp',
  formatCount: (value: unknown) => String(value),
  formatMoney: (value: unknown) => `$${String(value)}`,
  formatPercent: (value: unknown) => `${String(value)}%`,
  formatSold: (value: unknown) => (value === null || value === undefined ? null : String(value)),
  resolveImage: (image?: string | null) => (image ? `/api/images/${image}` : '/fallback.webp')
}))
jest.mock('pkg-components', () => ({
  StatusTag: ({ label }: { label: string }) => <span>status:{label}</span>,
  StockLevel: ({ stock, maxStock, minStock }: { stock: number, maxStock: number, minStock: number }) => (
    <span data-testid='stock-level'>{stock}/{minStock}/{maxStock}</span>
  ),
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>
}))

const cells = inventoryCells<InventoryProduct>({
  categoryNames: new Map([['c1', 'General']]),
  lowStockThreshold: 5,
  formatDateTime: value => value
})
const renderCell = (id: keyof typeof cells, row: InventoryProduct) => render(<>{cells[id]?.(row)}</>)

const product: InventoryProduct = {
  pId: 'p1', pName: 'Agua', ProPrice: 15000, ProDescuento: 20000, stock: 23, manageStock: true, minStock: 1, maxStock: 5,
  carProId: 'c1', ProBarCode: '7701', pCode: 'GEN-1', totalSold: 2, getAllAvailableProduct: []
}
const extra: InventoryProduct = { pId: 'ex1', pName: 'Queso', ProPrice: 500, stock: 4, manageStock: true, availableStock: 4 }

describe('inventoryCells', () => {
  it('producto: categoría, descuento, valor en stock, sobre stock y horario', () => {
    renderCell('category', product)
    expect(screen.getByText('General')).toBeTruthy()
    renderCell('price', product)
    expect(screen.getByText('-25% (antes $20000)')).toBeTruthy()
    renderCell('value', product)
    expect(screen.getByText('$345000')).toBeTruthy()
    renderCell('status', product)
    expect(screen.getByText('status:Sobre stock')).toBeTruthy()
    renderCell('info', product)
    expect(screen.getByText('Todos los días')).toBeTruthy()
  })

  it('complemento: lo que no aplica se muestra «—», sin «Sin categoría», código vacío ni horario inventado', () => {
    for (const id of ['category', 'code', 'sold', 'info'] as const) {
      const { container, unmount } = renderCell(id, extra)
      expect(container.textContent).toBe('—')
      unmount()
    }
    const { container } = renderCell('stock', extra)
    expect(container.textContent).not.toContain('Sin máximo configurado')
    expect(screen.getByTestId('stock-level').textContent).toBe('4/5/10')
  })

  it('el localizador de compromisos recibe el tipo de unidad', () => {
    const typed = inventoryCells<InventoryProduct>({
      categoryNames: new Map(), lowStockThreshold: 5, formatDateTime: value => value, unitTypeOf: () => 'EXTRA'
    })
    render(<>{typed.stock?.({ ...extra, reservedStock: 2, availableStock: 2 })}</>)
    expect(screen.getByText('2 en pedidos').getAttribute('data-unit-type')).toBe('EXTRA')
  })
})

describe('ProductCell: demás imágenes', () => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  const hover = async (row: InventoryProduct, unitType?: 'PRODUCT' | 'EXTRA', coverOnly?: boolean) => {
    const loader = jest.fn(async () => ['/api/images/a.png', '/api/images/b.png'])
    const { container } = render(
      <CatalogImagesProvider loader={loader}><ProductCell coverOnly={coverOnly} product={row} unitType={unitType} /></CatalogImagesProvider>
    )
    fireEvent.pointerEnter(container.firstElementChild!)
    await act(async () => { await jest.advanceTimersByTimeAsync(200) })
    return loader
  }

  it('al pasar por el producto se pueden recorrer', async () => {
    const loader = await hover({ ...product, ProImage: 'a.png' })
    expect(loader).toHaveBeenCalledWith('PRODUCT', 'p1')
    expect(screen.getByAltText('Agua, imagen 2')).toBeTruthy()
  })

  it('un complemento pide las suyas', async () => {
    expect(await hover({ ...extra, ProImage: 'a.png' }, 'EXTRA')).toHaveBeenCalledWith('EXTRA', 'ex1')
  })

  it('en filas donde se digita no carga la galería: no agrega paradas de Tab', async () => {
    expect(await hover({ ...product, ProImage: 'a.png' }, 'PRODUCT', true)).not.toHaveBeenCalled()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('sin portada no pide nada', async () => {
    expect(await hover(product)).not.toHaveBeenCalled()
  })
})
