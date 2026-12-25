import { act, renderHook } from '@testing-library/react'

import { useSavedDraft } from './useSavedDraft'

const setup = () => renderHook(({ initial, identity }: { initial: { name: string }, identity: string }) => useSavedDraft(initial, identity), { initialProps: { initial: { name: 'A' }, identity: 'c-1' } })

describe('borrador de datos guardados', () => {
  it('una relectura no borra lo escrito; al descartar se ve lo último guardado', () => {
    const { result, rerender } = setup()
    act(() => { result.current.setValues({ name: 'escrito' }) })
    rerender({ initial: { name: 'B' }, identity: 'c-1' })
    expect(result.current).toMatchObject({ values: { name: 'escrito' }, dirty: true })
    act(() => { result.current.reset() })
    expect(result.current).toMatchObject({ values: { name: 'B' }, dirty: false })
  })
  it('sin cambios toma lo nuevo, y otra identidad siempre reinicia', () => {
    const { result, rerender } = setup()
    rerender({ initial: { name: 'B' }, identity: 'c-1' })
    expect(result.current.values).toEqual({ name: 'B' })
    act(() => { result.current.setValues({ name: 'escrito' }) })
    rerender({ initial: { name: 'C' }, identity: 'c-2' })
    expect(result.current).toMatchObject({ values: { name: 'C' }, dirty: false })
  })
  it('tras guardar conserva lo enviado hasta que llega la relectura', () => {
    const { result, rerender } = setup()
    act(() => { result.current.setValues({ name: ' B ' }) })
    act(() => { result.current.saved() })
    expect(result.current).toMatchObject({ values: { name: ' B ' }, dirty: false })
    rerender({ initial: { name: 'B' }, identity: 'c-1' })
    expect(result.current).toMatchObject({ values: { name: 'B' }, dirty: false })
  })
  it('si la relectura llegó antes de confirmar el guardado, se queda con ella', () => {
    const { result, rerender } = setup()
    act(() => { result.current.setValues({ name: ' B ' }) })
    const { saved } = result.current
    rerender({ initial: { name: 'B' }, identity: 'c-1' })
    act(() => { saved() })
    expect(result.current).toMatchObject({ values: { name: 'B' }, dirty: false })
  })
})
