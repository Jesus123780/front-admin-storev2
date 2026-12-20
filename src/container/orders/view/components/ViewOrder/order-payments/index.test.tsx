import '@testing-library/jest-dom'

import {
 render, screen, within 
} from '@testing-library/react'
import React from 'react'

import OrderPayments, { minorToDecimal } from './index'

jest.mock('pkg-components', () => {
  const actual = jest.requireActual('pkg-components')
  return { ...actual, getNumberCurrency: () => 'COP' }
})

const cashRounding = {
  applied: true,
  saleTotalMinor: '18730674',
  collectedMinor: '18730000',
  roundingMinor: '-674',
  message: 'Redondeo a cuenta 5395'
}

it('convierte unidades menores a decimal exacto sin float', () => {
  expect(minorToDecimal('18730674')).toBe('187306.74')
  expect(minorToDecimal('-674')).toBe('-6.74')
  expect(minorToDecimal('0')).toBe('0.00')
  expect(minorToDecimal('12a')).toBeNull()
  expect(minorToDecimal(undefined)).toBeNull()
})

it('redondeo en efectivo: cobrado principal, ajuste neutral y sin alerta', () => {
  const { container } = render(<OrderPayments paymentMethod={{ name: 'Efectivo', icon: 'IconWallet' } as never} cashRounding={cashRounding as never} change={0} />)
  expect(screen.getAllByText('Importe cobrado').length).toBeGreaterThan(0)
  // La explicación con la cuenta vive en la trazabilidad contable (plegada).
  expect(screen.getByText('Redondeo a cuenta 5395')).toBeInTheDocument()
  expect(container.querySelector('[data-kind="adjustment"] dd')?.textContent).toMatch(/^−/)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('sin redondeo ni evidencia: no inventa importes ni muestra la fila de redondeo', () => {
  render(<OrderPayments paymentMethod={{ name: 'Tarjeta', icon: 'IconVisa' } as never} />)
  expect(screen.queryByText('Ajuste por redondeo')).not.toBeInTheDocument()
  expect(screen.getByText('No aplica')).toBeVisible()
})

it('efectivo sin vuelto registrado muestra "No registrado", nunca cero', () => {
  const { container } = render(<OrderPayments paymentMethod={{ name: 'Efectivo', icon: 'IconWallet' } as never} cashRounding={null} />)
  expect(container.querySelector('[data-kind="change"] dd')?.textContent).toBe('No registrado')
})

it('cambio registrado en pago no efectivo: «Revisar» visible en la cabecera plegada', () => {
  render(<OrderPayments paymentMethod={{ name: 'Tarjeta', icon: 'IconVisa' } as never} change={5000} />)
  const toggle = screen.getByRole('button', { name: /Método de pago/ })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(within(toggle).getByText('Revisar')).toBeInTheDocument()
})

it('efectivo con vuelto: sin «Revisar» en la cabecera', () => {
  render(<OrderPayments paymentMethod={{ name: 'Efectivo', icon: 'IconWallet' } as never} change={5000} />)
  expect(within(screen.getByRole('button', { name: /Método de pago/ })).queryByText('Revisar')).not.toBeInTheDocument()
})
