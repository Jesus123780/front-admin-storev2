import { render } from '@testing-library/react'
import React from 'react'

import { MovementForm } from './MovementForm'

const mockOffered: string[][] = []
jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components'),
  NewSelect: ({ options }: { options: Array<{ id: string }> }) => { mockOffered.push(options.map(option => option.id)); return null }
}))

const offered = (canSpend: boolean) => {
  mockOffered.length = 0
  render(<MovementForm busy={false} canSpend={canSpend} onCancel={jest.fn()} onDirty={jest.fn()} onSubmit={jest.fn(async () => true)} sessionId='s1' />)
  return mockOffered[0]
}

it('sin permiso de salidas solo ofrece agregar dinero o pagar al domiciliario de una venta', () => {
  expect(offered(false)).toEqual(['MANUAL_IN', 'DELIVERY_PAYOUT'])
  expect(offered(true)).toEqual(['MANUAL_IN', 'MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'TIP_PAYOUT', 'CASH_DROP', 'DELIVERY_PAYOUT'])
})
