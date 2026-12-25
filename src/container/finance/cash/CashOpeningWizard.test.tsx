import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { CashRegister } from 'npm-pkg-hook'
import { emptyCashCount } from 'pkg-components'
import React from 'react'

import { CashOpeningWizard } from './CashOpeningWizard'

it('Enter avanza por el conteo hasta «Continuar» y el paso nuevo recibe el foco', () => {
  render(
    <CashOpeningWizard
      canClassify counts={emptyCashCount()} methods={[]} methodsReady notes='' onCancel={jest.fn()} onCountsChange={jest.fn()} onManageMethods={jest.fn()} onNotesChange={jest.fn()} onReferenceChange={jest.fn()}
      onSelectedPaymentChange={jest.fn()} onSourceChange={jest.fn()} onSubmit={jest.fn()} previousReady previousRetainedMinor={null} previousSessionId={null} reference=''
      register={{ id: 'A', name: 'Barra', minimumFloatMinor: '0', defaultFloatMinor: '0' } as CashRegister} selectedPaymentIds={[]} source='TREASURY'
    />
  )
  const quantities = screen.getAllByRole('spinbutton')
  quantities[0].focus()
  fireEvent.keyDown(quantities[0], { key: 'Enter' })
  expect(document.activeElement).toBe(quantities[1])
  const last = quantities[quantities.length - 1]
  fireEvent.keyDown(last, { key: 'Enter' })
  const next = screen.getByRole('button', { name: /Continuar/ })
  expect(document.activeElement).toBe(next)
  fireEvent.click(next)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Medios de pago del turno' }))
})
