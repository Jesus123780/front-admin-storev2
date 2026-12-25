import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { CheckoutFiscalCustomer } from './CheckoutFiscalCustomer'

let mockEnabled = true
let mockCustomer: Record<string, unknown> = {}
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('./CustomerFiscalDialog', () => ({ CustomerFiscalDialog: () => <div>formulario</div> }))
jest.mock('npm-pkg-hook', () => ({ useFiscalEnabled: () => mockEnabled, useFiscalCustomer: () => mockCustomer }))
const client = { cliId: 'c-1', clientName: 'Ana' }

describe('cliente de la venta en caja', () => {
  beforeEach(() => { mockEnabled = true; mockCustomer = { party: null, loading: false } })
  it('no aparece con el módulo apagado ni sin cliente', () => {
    expect(render(<CheckoutFiscalCustomer client={null} />).container.innerHTML).toBe('')
    // El cliente genérico de las ventas anónimas no es una persona a quien facturar.
    expect(render(<CheckoutFiscalCustomer client={{ ...client, cliId: 't-1', idStore: 't-1' }} />).container.innerHTML).toBe('')
    mockEnabled = false
    expect(render(<CheckoutFiscalCustomer client={client} />).container.innerHTML).toBe('')
  })
  it('avisa que saldrá a consumidor final y deja completar los datos', () => {
    render(<CheckoutFiscalCustomer client={client} />)
    expect(screen.getByText(/consumidor final/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar datos para factura' }))
    expect(screen.getByText('formulario')).toBeTruthy()
  })
  it('si no pudo consultar no afirma que saldrá a consumidor final', () => {
    mockCustomer = { party: null, loading: false, error: new Error('red') }
    render(<CheckoutFiscalCustomer client={client} />)
    expect(screen.queryByText(/consumidor final/)).toBeNull()
    expect(screen.getByText(/No se pudieron consultar/)).toBeTruthy()
  })
})
