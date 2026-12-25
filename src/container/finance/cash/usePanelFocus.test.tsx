import {
 act, render, screen 
} from '@testing-library/react'
import React from 'react'

import { usePanelFocus } from './usePanelFocus'

let focus: ReturnType<typeof usePanelFocus<HTMLDivElement>>
const Page = ({ view, ready = true }: { view: string, ready?: boolean }) => {
  focus = usePanelFocus<HTMLDivElement>(view)
  return <div ref={focus.root}><input aria-label='campo' />{ready && <section><h2>{view}</h2></section>}</div>
}

it('solo mueve el foco si la persona pidió el cambio', () => {
  const { rerender } = render(<Page view='a' />)
  rerender(<Page view='b' />)
  expect(document.activeElement).toBe(document.body)
  act(() => focus.request())
  rerender(<Page view='b' />)
  expect(document.activeElement).toBe(document.body)
  // El panel tarda en cargar: la petición espera.
  rerender(<Page ready={false} view='c' />)
  rerender(<Page view='c' />)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'c' }))
})

it('no quita el foco a quien escribe ni tras cancelar', () => {
  const { rerender } = render(<Page view='a' />)
  act(() => focus.request())
  screen.getByLabelText('campo').focus()
  rerender(<Page view='b' />)
  expect(document.activeElement).toBe(screen.getByLabelText('campo'))
  screen.getByLabelText('campo').blur()
  act(() => { focus.request(); focus.cancel() })
  rerender(<Page view='c' />)
  expect(document.activeElement).toBe(document.body)
})

it('una petición inmediata caduca si la vista no cambia en ese render', () => {
  const { rerender } = render(<Page view='a' />)
  act(() => focus.request(true))
  rerender(<Page view='a' />)
  rerender(<Page view='b' />)
  expect(document.activeElement).toBe(document.body)
  act(() => focus.request(true))
  rerender(<Page view='c' />)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'c' }))
})
