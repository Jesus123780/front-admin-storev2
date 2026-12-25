import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { CashRegister } from 'npm-pkg-hook'
import React from 'react'

import { RegisterSettings } from './RegisterSettings'

const row = (extra: Partial<CashRegister> = {}) => ({ id: 'A', code: 'C1', name: 'Barra', defaultFloatMinor: '15000000', minimumFloatMinor: '0', closingToleranceMinor: '100000', blindCountRequired: true, active: true, revision: 3, availability: 'AVAILABLE', ...extra }) as CashRegister
const onSave = jest.fn(async () => null)
const ui = (register: CashRegister) => <RegisterSettings busy={false} onDirty={jest.fn()} onSave={onSave} onTarget={jest.fn()} registers={[register]} target={{ mode: 'edit', id: 'A' }} />
const name = () => document.querySelector('[name="name"]') as HTMLInputElement
const send = () => act(async () => { fireEvent.submit(screen.getByRole('form')) })
beforeEach(() => {
  onSave.mockClear()
  window.matchMedia = jest.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia
})

it('guarda sobre la revisión que se estaba editando', async () => {
  render(ui(row()))
  fireEvent.change(name(), { target: { value: 'Terraza' } })
  await send()
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'A', expectedRevision: 3, name: 'Terraza' }))
})

it('una revisión nueva no pisa lo escrito ni deja enviarlo', async () => {
  const { rerender } = render(ui(row()))
  fireEvent.change(name(), { target: { value: 'Terraza' } })
  rerender(ui(row({ revision: 4, name: 'Patio' })))
  expect(name().value).toBe('Terraza')
  expect(screen.getByText('La caja cambió en otro equipo')).toBeInTheDocument()
  await send()
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cargar datos actuales' }))
  expect(name().value).toBe('Patio')
})

it('si el servidor ya tiene lo escrito, adopta la revisión sin avisar', () => {
  const { rerender } = render(ui(row()))
  fireEvent.change(name(), { target: { value: 'Terraza' } })
  rerender(ui(row({ revision: 4, name: 'Terraza' })))
  expect(screen.queryByText('La caja cambió en otro equipo')).toBeNull()
})

it('un dato inválido se marca en su campo y recibe el foco', async () => {
  render(ui(row()))
  fireEvent.change(name(), { target: { value: '' } })
  await send()
  expect(onSave).not.toHaveBeenCalled()
  expect(name()).toHaveAttribute('aria-invalid', 'true')
  expect(document.activeElement).toBe(name())
})
