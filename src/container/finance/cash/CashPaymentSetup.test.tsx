import { render, screen } from '@testing-library/react'
import React from 'react'

import { CashPaymentSetup, type PaymentSetupMethod } from './CashPaymentSetup'

const methods: PaymentSetupMethod[] = [
  { payId: 'cash', name: 'Efectivo', description: 'Billetes y monedas del cajón', financialKind: 'CASH', state: 'active' },
  { payId: 'nequi', name: 'Nequi', description: null, financialKind: 'DIGITAL_WALLET', state: 'active' }
] as PaymentSetupMethod[]

describe('CashPaymentSetup', () => {
  it('muestra la descripción configurada del medio y el texto de respaldo cuando falta', () => {
    render(<CashPaymentSetup methods={methods} selectedIds={[]} onSelectedChange={jest.fn()} onClassify={jest.fn()} />)
    expect(screen.getByText('Billetes y monedas del cajón')).toBeTruthy()
    expect(screen.getAllByText('Sin descripción configurada en Finanzas → Medios de pago.')).toHaveLength(1)
  })
})
