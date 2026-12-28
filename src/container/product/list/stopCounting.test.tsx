import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React, { type ReactNode } from 'react'

import { ListProducts } from './index'

/** Dejar de contar pone las existencias en 0: desde la lista se confirma antes. */
const mockNotify = jest.fn()
const mockManage = jest.fn()
let mockItem: Record<string, unknown>
let mockInactive: Record<string, unknown> | null = null

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useApolloClient: () => ({ cache: { evict: () => undefined, gc: () => undefined }, query: async () => ({}) }),
  useQuery: () => ({ data: { productFoodsAll: { data: [mockItem], pagination: { totalRecords: 1, totalPages: 1, currentPage: 1 } } }, loading: false, refetch: async () => ({}), networkStatus: 7 })
}))
jest.mock('next/link', () => ({ __esModule: true, default: () => null }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined }), useSearchParams: () => new URLSearchParams() }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true, can: () => false }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('../../../context/PosEmbedContext', () => ({ usePosEmbed: () => ({ cart: null }) }))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useLastShown'),
  ProductStatus: { ACTIVE: 1 }, useInactiveInventory: (pIds: string[] | null) => pIds && mockInactive, useRefreshOnSales: () => undefined, useStore: () => [null], useUnprofitableProducts: () => [null, {}], useUpdateManageStock: () => [mockManage], useUpdateStatusProduct: () => [() => undefined]
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ children, show, onConfirm, onCancel, confirm, cancel }: { children: ReactNode, show: boolean, onConfirm: () => void, onCancel: () => void, confirm: string, cancel: string }) =>
      show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm), h('button', { onClick: onCancel, type: 'button' }, cancel)) : null,
    AlertInfo: ({ message }: { message: string }) => h('p', null, message), EmptyData: () => null, getGlobalStyle: () => '', Icon: () => null, MiniCardProduct: () => null, Pagination: () => null,
    Text: ({ children }: { children: ReactNode }) => h('p', null, children), useDateFormatter: () => ({ formatDateTime: () => '' })
  }
})
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: {} }))
jest.mock('../disable/DisableProductDialog', () => ({
  DisableProductDialog: ({ product, writeOffOnly }: { product: { pName: string } | null, writeOffOnly?: boolean }) => product && writeOffOnly ? <p>{`Baja de ${product.pName}`}</p> : null
}))
jest.mock('./InventoryCells', () => ({ inventoryCells: () => ({}) }))
jest.mock('./InventoryTable', () => ({
  InventoryTable: ({ rows, cells }: { rows: unknown[], cells: { actions: (row: unknown) => ReactNode, value?: (row: unknown) => ReactNode } }) => rows.map((row, index) => <div key={index}>{cells.value?.(row)}{cells.actions(row)}</div>),
  InventoryTableCard: ({ children }: { children: ReactNode }) => children,
  InventoryTableEmpty: () => null
}))
jest.mock('./ProductListKpis', () => ({ ProductListKpis: () => null }))
jest.mock('./UnprofitableProductsDialog', () => ({ UnprofitableProductsDialog: () => null }))
jest.mock('./ProductListToolbar', () => ({ ProductListToolbar: jest.requireActual('react').forwardRef(() => null) }))
jest.mock('./useLowStockThreshold', () => ({ useLowStockThreshold: () => 5 }))
jest.mock('./ProductActions', () => ({
  BarcodeZoomModal: () => null, DETAIL_CHILD_MODAL_Z_INDEX: '1', formatCount: String, formatMoney: String, ProductDetailDrawer: () => null, RestockModal: () => null,
  RowActionsMenu: ({ actions }: { actions: Array<{ id: string, label: string, onSelect: () => void }> }) => actions.map(action => <button key={action.id} onClick={action.onSelect} type='button'>{action.label}</button>)
}))

const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => {
  jest.clearAllMocks()
  mockManage.mockResolvedValue({ success: true, message: 'ok' })
  mockItem = { pId: 'cafe', pName: 'Café', stock: 10, manageStock: true, pState: 1 }
})

describe('Dejar de contar desde la lista', () => {
  it('con existencias pide confirmar: seguir contando no cambia nada; confirmar lo apaga', async () => {
    render(<ListProducts />)
    await click('Desactivar control de stock')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Tienes 10 unidades de Café')
    expect(mockManage).not.toHaveBeenCalled()
    await click('Seguir contando')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(mockManage).not.toHaveBeenCalled()

    await click('Desactivar control de stock')
    await click('Dejar de contar')
    expect(mockManage.mock.calls).toEqual([[{ pId: 'cafe', stock: 10, manageStock: false }]])
  })

  it.each([[{ stock: 0 }, 'Desactivar control de stock', false], [{ manageStock: false }, 'Activar control de stock', true]])('con %j no hay nada que perder: se aplica sin preguntar', async (values, label, manageStock) => {
    mockItem = { ...mockItem, ...values }
    render(<ListProducts />)
    await click(label)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(mockManage).toHaveBeenCalledWith(expect.objectContaining({ pId: 'cafe', manageStock }))
  })
})

describe('Existencias de los productos eliminados', () => {
  const held = { units: 10, bookValue: '1000.00', uncontrolledValue: '0.00', uncostedUnits: 0 }
  beforeEach(() => { mockItem = { ...mockItem, pState: 0 } })
  afterEach(() => { mockInactive = null })

  it('muestra lo que conservan y abre la baja del producto', async () => {
    mockInactive = { products: 1, ...held, items: [{ pId: 'cafe', ...held }] }
    render(<ListProducts mode='disabled' />)
    expect(screen.getByText('1 producto eliminado conserva 10 unidades y 1000.00 en libros. Sigue siendo inventario del negocio: da de baja lo que ya no tengas.')).toBeInTheDocument()
    await click('Dar de baja existencias de Café')
    expect(screen.getByText('Baja de Café')).toBeInTheDocument()
  })

  it('sin costos visibles solo dice las unidades; valor sin control de stock no ofrece baja', () => {
    mockInactive = { products: 2, ...held, bookValue: null, uncontrolledValue: null, items: [{ pId: 'cafe', ...held, units: 0, bookValue: '40.00', uncontrolledValue: '40.00' }] }
    render(<ListProducts mode='disabled' />)
    expect(screen.getByText(/^2 productos eliminados conservan 10 unidades\. /)).toBeInTheDocument()
    expect(screen.getByText('40.00 sin control de stock')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dar de baja/ })).toBeNull()
  })

  it('si no conservan nada, ni aviso ni acción; y el catálogo activo no lo consulta', () => {
    mockInactive = { products: 0, ...held, units: 0, bookValue: '0.00', items: [] }
    const { unmount } = render(<ListProducts mode='disabled' />)
    expect(screen.queryByText(/eliminados? conserva/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Dar de baja/ })).toBeNull()
    unmount()
    mockInactive = { products: 1, ...held, units: 0, uncontrolledValue: '1000.00', items: [] }
    const uncontrolled = render(<ListProducts mode='disabled' />)
    expect(screen.getByText(/1000\.00 es de unidades sin control de stock: para retirarlo, restaura el producto/)).toBeInTheDocument()
    uncontrolled.unmount()
    render(<ListProducts />)
    expect(screen.queryByText(/eliminados? conserva/)).toBeNull()
  })
})
