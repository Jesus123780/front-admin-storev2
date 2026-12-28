import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import { OrdersView } from '.'
import { BOARD_COLUMNS } from './model/orderBoard.fixtures'

const notify = jest.fn()
const move = jest.fn()
const setColumnSort = jest.fn()
const boardRefetch = jest.fn()
const ordersRefetch = jest.fn()
const mockBoardData: { columns: unknown[], counts: Record<string, unknown> } = { columns: [], counts: {} }
const mockShown: { board: string[], chips: string[] } = { board: [], chips: [] }
const POSITION = { above: 'B', below: 'C' }

jest.mock('@apollo/client', () => ({ useApolloClient: () => ({ cache: { identify: () => undefined, modify: () => undefined } }) }))
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
jest.mock('pkg-components/stories/organisms/ModalDetailOrder/type', () => ({ EOrderQueryParams: { CODE: 'code' } }))
jest.mock('npm-pkg-hook', () => {
  const board = { get columns () { return mockBoardData.columns }, refetch: (...args: unknown[]) => boardRefetch(...args) }
  const orders = [null, { orders: [], refetch: (...args: unknown[]) => ordersRefetch(...args), loading: false, error: null, networkStatus: 7, get counts () { return mockBoardData.counts }, unclassified: { count: 0, refundPending: 0 }, pageInfo: {}, setPage: jest.fn() }]
  const queryParams = { handleQuery: jest.fn(), getParams: () => null }
  return {
  getDateFormatter: () => ({ settings: { timezone: 'America/Bogota' }, formatDateTime: () => 'fecha' }),
  SALES_LIST_PAGE: 'list',
  useRefreshOnSales: () => undefined,
  useFinancialPaymentMethods: () => ({ data: null }),
  useGetSale: () => ({ handleGetSale: jest.fn() }),
  useManageQueryParams: () => queryParams,
  useMoveOrderOnBoard: () => ({ moveOrder: jest.fn() }),
  useSetOrderBoardColumnSort: () => ({ setColumnSort: (...args: unknown[]) => setColumnSort(...args) }),
  useOrderBoardColumns: () => board,
  useOrdersFromStore: () => orders,
  useOrderStatusTypes: () => ({ data: null }),
  useOrderWorkflowActions: () => ({ reorderStatuses: jest.fn() }),
  usePrintSaleTicket: () => [jest.fn()],
  useStoreTables: () => [undefined]
  }
})
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true, storeId: 's1' }) }))
jest.mock('../report/useOrderReceiptPdf', () => ({ useOrderReceiptPdf: () => ({ download: jest.fn(), downloading: false }) }))
jest.mock('../notifications', () => ({
  OrderNoticesProvider: ({ children }: { children: React.ReactNode }) => children,
  SendNoticeModal: () => null, UndoNoticeBar: () => null, useOrderNotices: () => ({ trackMove: () => undefined })
}))
jest.mock('./hooks/useSaleDetail', () => {
  const sale = { detail: { code: null, status: 'idle' }, historyOpen: false, openSale: jest.fn(), openHistory: jest.fn(), changeHistoryOpen: jest.fn(), hideSale: jest.fn(), closeSale: jest.fn() }
  return { useSaleDetail: () => sale }
})
jest.mock('./hooks/useBoardMoves', () => {
  const moves = { orders: [], pendingCodes: new Set(), move: (...args: unknown[]) => move(...args) }
  return { useBoardMoves: () => moves }
})
jest.mock('./hooks/useSaleParamSync', () => ({ useSaleParamSync: () => undefined }))
jest.mock('./components/OrdersSummary', () => ({ OrdersSummary: () => null }))
jest.mock('./components/OrdersToolbar', () => ({
  OrdersToolbar: ({ sort, onSort, chips }: { sort: string, onSort: (sort: string) => void, chips: Array<{ id: string }> }) => {
    mockShown.chips = chips.map(chip => chip.id)
    return <button type='button' data-sort={sort} onClick={() => onSort('oldest')}>Más antiguos</button>
  }
}))
jest.mock('./components/ListOrders', () => ({ ListOrders: () => null }))
jest.mock('./components/ModalOrder', () => ({ ModalOrder: () => null }))
jest.mock('./components/ModalStatusTypes', () => ({ ModalStatusTypes: () => null }))
jest.mock('./components/BoardRejectFlow', () => ({ BoardRejectFlow: () => null }))
jest.mock('./components/OrdersStates', () => ({ OrdersEmpty: () => null, OrdersError: () => null, OrdersSkeleton: () => null }))
jest.mock('./components/DragOrders', () => ({
  DragOrders: ({ model, onMove, onColumnSort }: { model: { columns: Array<{ id: string }> }, onMove: (code: string, from: string, to: string, position?: object) => void, onColumnSort?: (id: string, mode: string) => void }) => {
    mockShown.board = model.columns.map(column => column.id)
    return <>
      <button type='button' onClick={() => onMove('A', 'st-1', 'st-1', { above: 'B', below: 'C' })}>Reordenar</button>
      <button type='button' onClick={() => onMove('A', 'st-1', 'st-2', { above: 'B', below: 'C' })}>Cambiar etapa</button>
      <button type='button' onClick={() => onColumnSort?.('st-1', 'DATE')}>Por fecha</button>
    </>
  }
}))

const renderView = () => render(
  <Context.Provider value={{ sendNotification: notify } as never}>
    <OrdersView query={undefined as never} />
  </Context.Provider>
)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const sortShown = () => screen.getByRole('button', { name: 'Más antiguos' }).getAttribute('data-sort')

beforeEach(() => { jest.clearAllMocks() })

describe('tablero de órdenes: soltar una tarjeta', () => {
  it('en «Orden de cada etapa» reordenar envía la posición', () => {
    renderView()
    click('Reordenar')
    expect(move).toHaveBeenCalledWith('A', 'st-1', 'st-1', POSITION)
    expect(notify).not.toHaveBeenCalled()
  })

  it('en otra vista, reordenar solo cambia a «Orden de cada etapa»: no guarda una posición de esa vista', () => {
    renderView()
    click('Más antiguos')
    expect(sortShown()).toBe('oldest')
    click('Reordenar')
    expect(move).not.toHaveBeenCalled()
    expect(sortShown()).toBe('manual')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Orden de cada etapa', description: expect.stringMatching(/arrastra de nuevo/) }))
    // Already in manual order: the next drop is a real position.
    click('Reordenar')
    expect(move).toHaveBeenCalledWith('A', 'st-1', 'st-1', POSITION)
  })

  it('en otra vista, cambiar de etapa mueve sin posición (entra por fecha)', () => {
    renderView()
    click('Más antiguos')
    click('Cambiar etapa')
    expect(move).toHaveBeenCalledWith('A', 'st-1', 'st-2', undefined)
    expect(sortShown()).toBe('oldest')
  })
})

describe('tablero de órdenes: orden de una etapa', () => {
  it('guardado pero falla la recarga: no dice «No se guardó»', async () => {
    setColumnSort.mockResolvedValueOnce('Listos se ordena por fecha.')
    boardRefetch.mockRejectedValueOnce(new Error('Sin conexión'))
    renderView()
    await act(async () => { click('Por fecha') })
    expect(notify).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'No se guardó el orden' }))
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Orden de la etapa', backgroundColor: 'warning' }))
  })

  it('si la mutación falla avisa que no se guardó', async () => {
    setColumnSort.mockRejectedValueOnce(new Error('Sin permiso'))
    renderView()
    await act(async () => { click('Por fecha') })
    expect(notify).toHaveBeenCalledWith({ title: 'No se guardó el orden', description: 'Sin permiso', backgroundColor: 'error' })
    expect(boardRefetch).not.toHaveBeenCalled()
  })
})

describe('tablero de órdenes: CORREGIDAS solo ocupa espacio si tiene ventas', () => {
  const all = BOARD_COLUMNS.map(column => column.id)
  afterEach(() => { mockBoardData.columns = []; mockBoardData.counts = {} })
  it.each([[0, all.filter(id => id !== 'CORRECTED')], [1, all]])('con %i: tablero y filtros muestran las mismas columnas', (count, expected) => {
    mockBoardData.columns = BOARD_COLUMNS
    mockBoardData.counts = { CORRECTED: { count, refundPending: 0 } }
    renderView()
    expect(mockShown).toEqual({ board: expected, chips: expected })
  })
})
