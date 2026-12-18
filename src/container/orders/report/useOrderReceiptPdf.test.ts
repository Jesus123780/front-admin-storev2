import { act, renderHook } from '@testing-library/react'

import { useOrderReceiptPdf } from './useOrderReceiptPdf'

const loadInput = jest.fn()
const savePdf = jest.fn()

jest.mock('@apollo/client', () => ({ useApolloClient: () => ({}) }))
jest.mock('npm-pkg-hook', () => ({ useStore: () => [{ idStore: 'store-1' }] }))
jest.mock('../../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: { receiptHeader: '', receiptFooter: '' } }) }))
jest.mock('./load-order-report', () => ({ loadOrderReportInput: (...args: unknown[]) => loadInput(...args) }))
jest.mock('./report-model', () => ({ buildOrderReport: (input: unknown) => input }))
jest.mock('./OrderReportPdf', () => ({ downloadOrderReport: (...args: unknown[]) => savePdf(...args) }))

beforeEach(() => { jest.clearAllMocks() })

describe('useOrderReceiptPdf: resultado de la descarga', () => {
  it('resuelve true cuando guarda el PDF', async () => {
    loadInput.mockResolvedValue({ code: 'A' })
    const { result } = renderHook(() => useOrderReceiptPdf())
    let saved: boolean | undefined
    await act(async () => { saved = await result.current.download('A') })
    expect(saved).toBe(true)
    expect(savePdf).toHaveBeenCalledTimes(1)
  })

  it('una segunda descarga mientras otra sigue en curso resuelve false y no genera PDF', async () => {
    let release: (value: unknown) => void = () => undefined
    loadInput.mockReturnValueOnce(new Promise(resolve => { release = resolve }))
    const { result } = renderHook(() => useOrderReceiptPdf())
    let first: Promise<boolean> = Promise.resolve(false)
    let second: boolean | undefined
    await act(async () => {
      first = result.current.download('A')
      second = await result.current.download('B')
    })
    expect(second).toBe(false)
    await act(async () => { release({ code: 'A' }); await first })
    await expect(first).resolves.toBe(true)
    expect(loadInput).toHaveBeenCalledTimes(1)
    expect(savePdf).toHaveBeenCalledTimes(1)
  })
})
