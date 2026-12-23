import { act, renderHook } from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { useScopedSettings } from './useScopedSettings'

type Deferred = { resolve: (value: { success: boolean, message: string }) => void }

const pending: Deferred[] = []
const upsertConfiguration = jest.fn(() => new Promise(resolve => { pending.push({ resolve }) }))
const refetch = jest.fn()
const stored = { configurations: [{ key: 'taxRate', value: 5 }] as Array<{ key: string, value: unknown }> }

jest.mock('npm-pkg-hook', () => ({
  ConfigurationScope: { STORE: 'STORE', USER: 'USER', APP: 'APP' },
  useGetConfigurations: () => ({ configurations: stored.configurations, loading: false, refetch }),
  useUpsertConfiguration: () => ({ upsertConfiguration }),
  useResetConfiguration: () => ({ resetConfiguration: jest.fn() })
}))

const sendNotification = jest.fn()
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <Context.Provider value={{ sendNotification } as never}>{children}</Context.Provider>
)

const defaults = { taxRate: 0, autoAccept: false }

const setup = () => renderHook(
  () => useScopedSettings({ scope: 'STORE' as never, componentName: 'StoreSettings', defaults }),
  { wrapper }
)

const flush = async () => { await act(async () => { await Promise.resolve() }) }

describe('useScopedSettings', () => {
  beforeEach(() => {
    pending.length = 0
    upsertConfiguration.mockClear()
    sendNotification.mockClear()
    refetch.mockReset()
  })

  it('merges stored values over defaults and reports customized keys', () => {
    const { result } = setup()
    expect(result.current.values).toEqual({ taxRate: 5, autoAccept: false })
    expect(result.current.customizedKeys).toEqual(['taxRate'])
  })

  it('reports stored keys even when the saved value equals the default (answered)', () => {
    const previous = stored.configurations
    stored.configurations = [{ key: 'taxRate', value: 5 }, { key: 'autoAccept', value: false }]
    try {
      const { result } = setup()
      expect(result.current.storedKeys).toEqual(['taxRate', 'autoAccept'])
      expect(result.current.customizedKeys).toEqual(['taxRate'])
    } finally {
      stored.configurations = previous
    }
  })

  it('serializes writes per key and sends only the latest queued value', async () => {
    const { result } = setup()
    act(() => {
      result.current.onChange('autoAccept', true)
      result.current.onChange('autoAccept', false)
      result.current.onChange('autoAccept', true)
    })
    expect(upsertConfiguration).toHaveBeenCalledTimes(1)
    expect(result.current.values.autoAccept).toBe(true)

    await act(async () => { pending[0].resolve({ success: true, message: '' }) })
    await flush()
    // The middle value (false) is skipped: last write wins.
    expect(upsertConfiguration).toHaveBeenCalledTimes(1)
    expect(result.current.status.autoAccept).toBe('saved')
  })

  it('sends the newer value when it differs from the in-flight one', async () => {
    const { result } = setup()
    act(() => {
      result.current.onChange('taxRate', 10)
      result.current.onChange('taxRate', 19)
    })
    await act(async () => { pending[0].resolve({ success: true, message: '' }) })
    await flush()
    expect(upsertConfiguration).toHaveBeenCalledTimes(2)
    expect(upsertConfiguration).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'taxRate', value: 19 }))
  })

  it('rolls back to the server value and notifies on failure', async () => {
    const { result } = setup()
    act(() => { result.current.onChange('taxRate', 50) })
    expect(result.current.values.taxRate).toBe(50)
    await act(async () => { pending[0].resolve({ success: false, message: 'Sin permiso' }) })
    await flush()
    expect(result.current.values.taxRate).toBe(5)
    expect(result.current.status.taxRate).toBe('error')
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se guardó "taxRate"', description: 'Sin permiso' }))
  })

  it('conserva el motivo del fallo hasta que el ajuste se guarda o se descarta el aviso', async () => {
    const { result } = setup()
    const reason = 'Los impuestos solo están disponibles para comercios en Colombia: registra el país de la tienda'
    act(() => { result.current.onChange('taxRate', 50) })
    await act(async () => { pending[0].resolve({ success: false, message: reason }) })
    await flush()
    expect(result.current.failures).toEqual({ taxRate: reason })
    act(() => { result.current.onChange('taxRate', 7) })
    expect(result.current.failures).toEqual({})
    await act(async () => { pending[1].resolve({ success: false, message: reason }) })
    await flush()
    expect(result.current.failures.taxRate).toBe(reason)
    act(() => { result.current.dismissFailure('taxRate') })
    expect(result.current.failures).toEqual({})
  })

  it('marca guardado si la respuesta falla pero el servidor ya tiene el valor', async () => {
    refetch.mockResolvedValue({ data: { getConfigurations: [{ key: 'taxRate', value: 50 }] } })
    const { result } = setup()
    act(() => { result.current.onChange('taxRate', 50) })
    await act(async () => { pending[0].resolve({ success: false, message: 'Error tras guardar' }) })
    await flush()
    expect(refetch).toHaveBeenCalled()
    expect(result.current.status.taxRate).toBe('saved')
    expect(result.current.values.taxRate).toBe(50)
    expect(sendNotification).not.toHaveBeenCalled()
  })
})

describe('useScopedSettings — server changes after a save', () => {
  it('shows a newer server value once the optimistic one was confirmed', async () => {
    stored.configurations = [{ key: 'taxRate', value: 5 }]
    const { result, rerender } = setup()
    act(() => { result.current.onChange('taxRate', 19) })
    await act(async () => { pending[pending.length - 1].resolve({ success: true, message: '' }) })
    await flush()

    stored.configurations = [{ key: 'taxRate', value: 19 }]
    rerender()
    stored.configurations = [{ key: 'taxRate', value: 7 }]
    rerender()
    expect(result.current.values.taxRate).toBe(7)
    stored.configurations = [{ key: 'taxRate', value: 5 }]
  })
})
