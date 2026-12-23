import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { DeliveryCheckout } from 'npm-pkg-hook'

import { amountText, DeliveryCheckoutPanel } from './index'

const method = { id: 'm1', name: 'Domicilio propio', mode: 'MERCHANT', providerType: 'OWN', allowFeeOverride: true, defaultFee: '5000.00' }
const checkout = (overrides: Partial<DeliveryCheckout> = {}): DeliveryCheckout => ({
  loading: false,
  pending: false,
  ready: true,
  blockingMessage: '',
  methods: [method],
  method,
  draft: { methodId: 'm1', customerFee: '5000.00', providerCost: '', providerName: '', providerRef: '' },
  totals: {
    merchandiseNet: '20000.00', posCharge: '5000.00', externalCharge: '0.00', thirdPartyPayable: '0.00',
    merchantCost: '0.00', checkoutTotal: '25000.00', merchantRevenue: '25000.00', customerTotal: '25000.00'
  },
  select: jest.fn(),
  edit: jest.fn(),
  retry: jest.fn(),
  ...overrides
} as unknown as DeliveryCheckout)

describe('DeliveryCheckoutPanel', () => {
  it('amountText conserva el decimal exacto que valida el hook', () => {
    expect(amountText(undefined)).toBe('')
    expect(amountText('')).toBe('')
    expect(amountText(5000.5)).toBe('5000.5')
    expect(amountText(12.34)).toBe('12.34')
  })

  it('usa los controles de pkg-components y muestra el resumen', () => {
    const c = checkout()
    render(<DeliveryCheckoutPanel checkout={c} />)
    expect(screen.getByText('Método de entrega')).toBeTruthy()
    expect(screen.getByText('Tarifa que paga el cliente')).toBeTruthy()
    expect(screen.getByText('A cobrar en POS')).toBeTruthy()
    expect(screen.getByText('Costo asumido por el comercio (opcional)')).toBeTruthy()
  })

  it('al escribir la tarifa envía el texto decimal al hook', () => {
    const c = checkout({ draft: { methodId: 'm1', customerFee: '', providerCost: '', providerName: '', providerRef: '' } } as Partial<DeliveryCheckout>)
    render(<DeliveryCheckoutPanel checkout={c} />)
    const input = document.querySelector('input[name="customerFee"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '7000' } })
    expect(c.edit).toHaveBeenCalledWith('customerFee', '7000')
  })

  it('con redondeo de efectivo: total de la venta, ajuste y lo que se cobra, sin «A cobrar en POS»', () => {
    render(<DeliveryCheckoutPanel checkout={checkout()} cashRounding={{ rounding: -50, payable: 24950 }} />)
    expect(screen.queryByText('A cobrar en POS')).toBeNull()
    expect(screen.getByText('Total de la venta')).toBeTruthy()
    expect(screen.getByText('Redondeo de efectivo')).toBeTruthy()
    expect(screen.getByText('A cobrar en efectivo')).toBeTruthy()
    expect(screen.getByText(/el redondeo solo ajusta el efectivo/)).toBeTruthy()
  })

  it('sin modalidades disponibles: aviso y reintento', () => {
    const c = checkout({ ready: false, blockingMessage: 'No hay modalidades', totals: null, method: null } as unknown as Partial<DeliveryCheckout>)
    render(<DeliveryCheckoutPanel checkout={c} />)
    expect(screen.getByText('No hay modalidades')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar modalidades' }))
    expect(c.retry).toHaveBeenCalled()
  })
})
