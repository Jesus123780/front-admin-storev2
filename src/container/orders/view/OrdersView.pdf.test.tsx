import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import { OrdersView } from '.'

const notify = jest.fn()
const download = jest.fn()
const noop = () => undefined

jest.mock('@apollo/client', () => ({ useApolloClient: () => ({ cache: { identify: () => undefined, modify: () => undefined } }) }))
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
jest.mock('pkg-components/stories/organisms/ModalDetailOrder/type', () => ({ EOrderQueryParams: { CODE: 'code' } }))
jest.mock('npm-pkg-hook', () => {
  const board = { columns: [] }
  const orders = [null, { orders: [], refetch: jest.fn(), loading: false, error: null, networkStatus: 7, counts: {}, unclassified: { count: 0, refundPending: 0 }, pageInfo: {}, setPage: jest.fn() }]
  const queryParams = { handleQuery: jest.fn(), getParams: () => null }
  return {
  getDateFormatter: () => ({ settings: { timezone: 'America/Bogota' }, formatDateTime: () => 'fecha' }),
  SALES_LIST_PAGE: 'list',
  useFinancialPaymentMethods: () => ({ data: null }),
  useGetSale: () => ({ handleGetSale: jest.fn() }),
  useManageQueryParams: () => queryParams,
  useMoveOrderOnBoard: () => ({ moveOrder: jest.fn() }),
  useSetOrderBoardColumnSort: () => ({ setColumnSort: jest.fn() }),
  useOrderBoardColumns: () => board,
  useOrdersFromStore: () => orders,
  useOrderStatusTypes: () => ({ data: null }),
  useOrderWorkflowActions: () => ({ reorderStatuses: jest.fn() }),
  usePrintSaleTicket: () => [jest.fn()],
  useStoreTables: () => [undefined]
  }
})
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => false, storeId: 's1' }) }))
jest.mock('../../../hooks/useRefreshOnSales', () => ({ useRefreshOnSales: () => undefined }))
jest.mock('../report/useOrderReceiptPdf', () => ({ useOrderReceiptPdf: () => ({ download, downloading: false }) }))
jest.mock('../notifications', () => ({
  OrderNoticesProvider: ({ children }: { children: React.ReactNode }) => children,
  SendNoticeModal: () => null, UndoNoticeBar: () => null, useOrderNotices: () => ({ trackMove: () => undefined })
}))
jest.mock('./hooks/useSaleDetail', () => {
  const sale = { detail: { code: null, status: 'idle' }, historyOpen: false, historyRequest: 0, openSale: jest.fn(), openHistory: jest.fn(), changeHistoryOpen: jest.fn(), hideSale: jest.fn(), closeSale: jest.fn() }
  return { useSaleDetail: () => sale }
})
jest.mock('./hooks/useBoardMoves', () => {
  const moves = { orders: [], pendingCodes: new Set(), move: jest.fn() }
  return { useBoardMoves: () => moves }
})
jest.mock('./hooks/useSaleParamSync', () => ({ useSaleParamSync: () => undefined }))
jest.mock('./components/OrdersSummary', () => ({ OrdersSummary: () => null }))
jest.mock('./components/OrdersToolbar', () => ({ OrdersToolbar: () => null }))
jest.mock('./components/ListOrders', () => ({ ListOrders: () => null }))
jest.mock('./components/ModalOrder', () => ({ ModalOrder: () => null }))
jest.mock('./components/ModalStatusTypes', () => ({ ModalStatusTypes: () => null }))
jest.mock('./components/BoardRejectFlow', () => ({ BoardRejectFlow: () => null }))
jest.mock('./components/OrdersStates', () => ({ OrdersEmpty: () => null, OrdersError: () => null, OrdersSkeleton: () => null }))
// Dos clics en el mismo frame: ambas llamadas leen el mismo render.
jest.mock('./components/DragOrders', () => ({
  DragOrders: ({ onPdf }: { onPdf: (code: string) => void }) => (
    <button type='button' onClick={() => { onPdf('A'); onPdf('B') }}>PDF doble</button>
  )
}))

const renderView = () => render(
  <Context.Provider value={{ sendNotification: notify } as never}>
    <OrdersView query={undefined as never} />
  </Context.Provider>
)

beforeEach(() => { jest.clearAllMocks() })

describe('tablero de órdenes: descarga de PDF', () => {
  it('dos clics en el mismo frame descargan una vez y notifican un solo éxito', async () => {
    let release: (value: boolean) => void = noop
    download.mockReturnValueOnce(new Promise<boolean>(resolve => { release = resolve }))
    renderView()
    fireEvent.click(screen.getByRole('button', { name: 'PDF doble' }))
    expect(download).toHaveBeenCalledTimes(1)
    expect(download).toHaveBeenCalledWith('A')
    await act(async () => { release(true) })
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'PDF descargado', backgroundColor: 'success' }))
  })

  it('una descarga que el hook rechaza por otra en curso no notifica éxito', async () => {
    download.mockResolvedValueOnce(false)
    renderView()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'PDF doble' })) })
    expect(notify).not.toHaveBeenCalled()
  })
})
