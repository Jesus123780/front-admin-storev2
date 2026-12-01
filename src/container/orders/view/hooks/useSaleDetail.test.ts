import {
  act, renderHook, waitFor
} from '@testing-library/react'

import type { OrderRecord } from '../../types'
import { useSaleDetail } from './useSaleDetail'

const setup = () => {
  const fetchSale = jest.fn(async (code: string) => ({ pCodeRef: code }) as unknown as OrderRecord)
  const syncQuery = jest.fn()
  const hook = renderHook(() => useSaleDetail({ fetchSale, syncQuery }))
  return { hook, fetchSale, syncQuery }
}

describe('useSaleDetail · panel de historial', () => {
  it('«Historial» abre la orden con el historial expandido y sube el pedido de scroll', async () => {
    const { hook } = setup()
    act(() => { hook.result.current.openHistory('A') })
    await waitFor(() => expect(hook.result.current.detail.loading).toBe(false))
    expect(hook.result.current.detail.code).toBe('A')
    expect(hook.result.current.historyOpen).toBe(true)
    expect(hook.result.current.historyRequest).toBe(1)
  })

  it('abrir otra orden de forma normal lo apaga', async () => {
    const { hook } = setup()
    act(() => { hook.result.current.openHistory('A') })
    await act(async () => { await hook.result.current.openSale('B') })
    expect(hook.result.current.detail.code).toBe('B')
    expect(hook.result.current.historyOpen).toBe(false)
  })

  it('refrescar o reintentar la misma orden («keep») lo conserva', async () => {
    const { hook } = setup()
    act(() => { hook.result.current.openHistory('A') })
    await act(async () => { await hook.result.current.openSale('A', false, 'keep') })
    expect(hook.result.current.historyOpen).toBe(true)
  })

  it('atrás del navegador sin ?sale= (hideSale) lo apaga sin tocar la URL', async () => {
    const { hook, syncQuery } = setup()
    act(() => { hook.result.current.openHistory('A') })
    await waitFor(() => expect(hook.result.current.detail.loading).toBe(false))
    syncQuery.mockClear()
    act(() => { hook.result.current.hideSale() })
    expect(hook.result.current.detail.open).toBe(false)
    expect(hook.result.current.historyOpen).toBe(false)
    expect(syncQuery).not.toHaveBeenCalled()
  })

  it('cerrar el detalle lo apaga y limpia ?sale=', async () => {
    const { hook, syncQuery } = setup()
    act(() => { hook.result.current.openHistory('A') })
    await waitFor(() => expect(hook.result.current.detail.loading).toBe(false))
    act(() => { hook.result.current.closeSale() })
    expect(hook.result.current.historyOpen).toBe(false)
    expect(syncQuery).toHaveBeenLastCalledWith('')
  })

  it('abrir el historial desde el panel sube el pedido; cerrarlo no', () => {
    const { hook } = setup()
    act(() => { hook.result.current.changeHistoryOpen(true) })
    act(() => { hook.result.current.changeHistoryOpen(false) })
    expect(hook.result.current.historyOpen).toBe(false)
    expect(hook.result.current.historyRequest).toBe(1)
  })
})
