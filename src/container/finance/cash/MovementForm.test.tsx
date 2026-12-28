import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { MovementForm } from './MovementForm'

it('cada dato que falta se marca en su campo y recibe el foco', () => {
  const onSubmit = jest.fn(async () => true)
  render(<MovementForm busy={false} canSpend onCancel={jest.fn()} onDirty={jest.fn()} onSubmit={onSubmit} sessionId='s1' />)
  const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement
  const send = () => fireEvent.submit(screen.getByRole('form'))
  send()
  expect(field('amount')).toHaveAttribute('aria-invalid', 'true')
  expect(document.getElementById(field('amount').getAttribute('aria-describedby') ?? '')).toHaveTextContent('Escribe el importe.')
  expect(document.activeElement).toBe(field('amount'))
  fireEvent.change(field('amount'), { target: { value: '5000' } })
  send()
  expect(document.activeElement).toBe(field('notes'))
  expect(onSubmit).not.toHaveBeenCalled()
  fireEvent.change(field('notes'), { target: { value: 'Cambio' } })
  send()
  expect(onSubmit).toHaveBeenCalledWith({ kind: 'movement', sessionId: 's1', type: 'MANUAL_IN', amount: '5000', reason: 'Cambio', reference: '' })
})
