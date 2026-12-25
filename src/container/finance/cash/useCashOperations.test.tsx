import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import { Context } from '../../../context/Context'
import { useCashOperations } from './useCashOperations'

const sendNotification = jest.fn()
const wrapper = ({ children }: { children: ReactNode }) => <Context.Provider value={{ sendNotification } as never}>{children}</Context.Provider>
const refresh = jest.fn(async () => [] as PromiseSettledResult<unknown>[])
const hook = () => renderHook(() => useCashOperations({ refresh }), { wrapper })
const confirmed = { data: { recordCashMovement: { id: 'm1' } } }

beforeEach(() => { sendNotification.mockClear(); refresh.mockClear() })

it('dos envíos a la vez ejecutan una sola operación', async () => {
  const { result } = hook()
  const request = jest.fn(async () => confirmed)
  await act(async () => { expect(await Promise.all([result.current.run('movement', { a: 1 }, request), result.current.run('movement', { a: 1 }, request)])).toEqual([true, false]) })
  expect(request).toHaveBeenCalledTimes(1)
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('si se pierde la respuesta, reintenta con la misma clave y rechaza datos distintos', async () => {
  const { result } = hook()
  const keys: string[] = []
  const lost = async (key: string) => { keys.push(key); throw new Error('Failed to fetch') }
  await act(async () => { expect(await result.current.run('movement', { a: 1 }, lost)).toBe(false) })
  expect(result.current.uncertain).toBe('movement')
  const other = jest.fn()
  await act(async () => { expect(await result.current.run('movement', { a: 2 }, other)).toBe(false) })
  expect(other).not.toHaveBeenCalled()
  await act(async () => { expect(await result.current.run('movement', { a: 1 }, async key => { keys.push(key); return confirmed })).toBe(true) })
  expect(keys[1]).toBe(keys[0])
  expect(result.current.uncertain).toBeNull()
})

it('un rechazo conocido libera el intento: se puede corregir y enviar con otra clave', async () => {
  const { result } = hook()
  const keys: string[] = []
  const rejected = async (key: string) => { keys.push(key); return { data: null, errors: [{ message: 'El código A ya identifica a la caja «Barra». Usa otro código.', extensions: { code: 'REGISTER_CODE_TAKEN' } }] } }
  await act(async () => { await result.current.run('register', { code: 'A' }, rejected) })
  expect(result.current).toMatchObject({ uncertain: null, error: 'El código A ya identifica a la caja «Barra». Usa otro código.' })
  await act(async () => { expect(await result.current.run('register', { code: 'B' }, async key => { keys.push(key); return { data: { saveCashRegister: { id: 'c' } } } })).toBe(true) })
  expect(keys[1]).not.toBe(keys[0])
  expect(result.current.error).toBe('')
})

it('no afirma éxito si el servidor responde sin datos', async () => {
  const { result } = hook()
  await act(async () => { expect(await result.current.run('movement', {}, async () => ({ data: null }))).toBe(false) })
  expect(result.current.notice).toBe('')
  expect(result.current.uncertain).toBe('movement')
})

it('cuando el servidor ya muestra el efecto, deja de bloquear', async () => {
  const { result } = hook()
  await act(async () => { await result.current.run('open', {}, async () => { throw new Error('red') }) })
  act(() => result.current.settle('La caja sí quedó abierta.'))
  expect(result.current).toMatchObject({ uncertain: null, error: '', notice: 'La caja sí quedó abierta.' })
})

it('la misma firma en otra operación también se rechaza: no reutiliza la clave', async () => {
  const { result } = hook()
  await act(async () => { await result.current.run('movement', { a: 1 }, async () => { throw new Error('red') }) })
  const other = jest.fn()
  await act(async () => { expect(await result.current.run('payout', { a: 1 }, other)).toBe(false) })
  expect(other).not.toHaveBeenCalled()
  expect(result.current.error).toContain('Ya lo comprobé')
})

it('si se guardó pero no se pudo actualizar, lo dice sin convertirlo en fallo', async () => {
  const { result } = hook()
  refresh.mockResolvedValueOnce([{ status: 'rejected', reason: new Error('red') }])
  await act(async () => { expect(await result.current.run('movement', {}, async () => confirmed)).toBe(true) })
  expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Actualización pendiente' }))
  expect(result.current).toMatchObject({ error: '', uncertain: null })
})

it('un error interno del servidor deja el resultado en duda: puede haberse guardado', async () => {
  const { result } = hook()
  const internal = Object.assign(new Error('falló'), { graphQLErrors: [{ message: 'falló', extensions: { code: 'INTERNAL_SERVER_ERROR' } }] })
  await act(async () => { await result.current.run('movement', {}, async () => { throw internal }) })
  expect(result.current.uncertain).toBe('movement')
})

it('liberar sin evidencia no afirma éxito y permite una operación nueva con otra clave', async () => {
  const { result } = hook()
  const keys: string[] = []
  await act(async () => { await result.current.run('count', { v: 1 }, async key => { keys.push(key); throw new Error('red') }, { target: { sessionId: 's1' } }) })
  expect(result.current.doubt).toEqual({ operation: 'count', target: { sessionId: 's1' } })
  act(() => result.current.settle('El turno cambió.', false))
  expect(result.current).toMatchObject({ uncertain: null, notice: '', advice: 'El turno cambió.' })
  await act(async () => { await result.current.run('movement', { v: 2 }, async key => { keys.push(key); return confirmed }) })
  expect(keys[1]).not.toBe(keys[0])
})

it('perder la sesión en el reintento no borra la duda: al volver se reenvía con la misma clave', async () => {
  const { result } = hook()
  const keys: string[] = []
  await act(async () => { await result.current.run('movement', { a: 1 }, async key => { keys.push(key); throw new Error('red') }) })
  const denied = async (key: string) => { keys.push(key); return { data: null, errors: [{ message: 'Sesión vencida', extensions: { code: 'UNAUTHENTICATED' } }] } }
  await act(async () => { await result.current.run('movement', { a: 1 }, denied) })
  expect(result.current.uncertain).toBe('movement')
  await act(async () => { expect(await result.current.run('movement', { a: 1 }, async key => { keys.push(key); return confirmed })).toBe(true) })
  expect(new Set(keys).size).toBe(1)
})

it('un rechazo de acceso en el primer envío sí es definitivo', async () => {
  const { result } = hook()
  await act(async () => { await result.current.run('movement', { a: 1 }, async () => ({ data: null, errors: [{ message: 'no', extensions: { code: 'FORBIDDEN' } }] })) })
  expect(result.current.uncertain).toBeNull()
})
