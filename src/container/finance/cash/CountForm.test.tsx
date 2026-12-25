import {
 createEvent, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { CountForm, type CountMode } from './CountForm'

const onSubmit = jest.fn(async () => true)
const show = (mode: CountMode = 'CLOSING') => render(<CountForm busy={false} mode={mode} onDirty={jest.fn()} onSubmit={onSubmit} session={{ blindCountRequired: true }} />)
const quantities = () => screen.getAllByRole('spinbutton') as HTMLInputElement[]
const enter = (element: Element, init = {}) => {
  const event = createEvent.keyDown(element, { key: 'Enter', ...init })
  fireEvent(element, event)
  return event.defaultPrevented
}
const send = () => fireEvent.submit(screen.getByRole('form'))
beforeEach(() => onSubmit.mockClear())

it('Enter en una cantidad pasa a la siguiente y nunca envía el conteo a medias', () => {
  show()
  const [first, second] = quantities()
  first.focus()
  // El navegador solo envía el formulario si nadie cancela la tecla.
  expect(enter(first)).toBe(true)
  expect(document.activeElement).toBe(second)
  expect(enter(second, { repeat: true })).toBe(true)
  expect(document.activeElement).toBe(second)
  const last = quantities().slice(-1)[0]
  last.focus()
  expect(enter(last)).toBe(true)
  expect(document.activeElement).toBe(screen.getByRole('checkbox'))
  expect(enter(screen.getByRole('checkbox'))).toBe(true)
  expect(document.activeElement).toBe(screen.getByRole('textbox'))
  expect(onSubmit).not.toHaveBeenCalled()
})

it('sin efectivo exige confirmarlo, señala el campo y contar de nuevo quita la confirmación', () => {
  show()
  send()
  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('confirma que no hay efectivo')
  expect(document.activeElement).toBe(quantities()[0])
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.change(quantities()[0], { target: { value: '1' } })
  fireEvent.change(quantities()[0], { target: { value: '0' } })
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  send()
  expect(onSubmit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox'))
  send()
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ confirmedZero: true }))
})

it('volver a contar exige motivo y lo marca en su campo', () => {
  show('RECOUNT')
  fireEvent.change(quantities()[0], { target: { value: '2' } })
  send()
  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true')
  expect(document.activeElement).toBe(screen.getByRole('textbox'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Billetes pegados' } })
  send()
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Billetes pegados', confirmedZero: false }))
})

it('en arqueo ciego no aparece lo esperado', () => {
  const session = { blindCountRequired: true, expectedBalanceMinor: '98765400', expectedAtCountMinor: '98765400' }
  const { container } = render(<CountForm busy={false} mode='CLOSING' onDirty={jest.fn()} onSubmit={onSubmit} session={session} />)
  expect(container.textContent).not.toMatch(/987/)
  expect(container.textContent).toContain('Conteo ciego')
})
