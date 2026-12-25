import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React, { type ReactNode } from 'react'

import { ListProducts } from './index'

/** Dejar de contar pone las existencias en 0: desde la lista se confirma antes. */
const mockNotify = jest.fn()
const mockManage = jest.fn()
let mockItem: Record<string, unknown>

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
  ProductStatus: { ACTIVE: 1 }, useRefreshOnSales: () => undefined, useStore: () => [null], useUnprofitableProducts: () => [null, {}], useUpdateManageStock: () => [mockManage], useUpdateStatusProduct: () => [() => undefined]
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ children, show, onConfirm, onCancel, confirm, cancel }: { children: ReactNode, show: boolean, onConfirm: () => void, onCancel: () => void, confirm: string, cancel: string }) =>
      show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm), h('button', { onClick: onCancel, type: 'button' }, cancel)) : null,
    EmptyData: () => null, getGlobalStyle: () => '', Icon: () => null, MiniCardProduct: () => null, Pagination: () => null,
    Text: ({ children }: { children: ReactNode }) => h('p', null, children), useDateFormatter: () => ({ formatDateTime: () => '' })
  }
})
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: {} }))
jest.mock('../disable/DisableProductDialog', () => ({ DisableProductDialog: () => null }))
jest.mock('./InventoryCells', () => ({ inventoryCells: () => ({}) }))
jest.mock('./InventoryTable', () => ({
  InventoryTable: ({ rows, cells }: { rows: unknown[], cells: { actions: (row: unknown) => ReactNode } }) => rows.map((row, index) => <div key={index}>{cells.actions(row)}</div>),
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
