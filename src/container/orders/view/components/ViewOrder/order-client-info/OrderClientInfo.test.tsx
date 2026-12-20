import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import OrderClientInfo from './index'

jest.mock('pkg-components', () => ({ Icon: () => null }))

describe('OrderClientInfo', () => {
  it('plegada por defecto: la cabecera resume con el nombre y alterna el cuerpo', () => {
    const { container } = render(<OrderClientInfo client={{ clientName: 'Ana', clientLastName: 'Pérez', clientNumber: '3001234567' } as never} />)
    const toggle = screen.getByRole('button', { name: /Cliente/ })
    const body = container.querySelector(`#${CSS.escape(toggle.getAttribute('aria-controls') ?? '')}`)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Ana Pérez')
    expect(body).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(body).toHaveAttribute('aria-hidden', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(body).toHaveAttribute('aria-hidden', 'true')
  })

  it('sin nombre: la cabecera dice «Cliente no identificado»', () => {
    render(<OrderClientInfo client={null} />)
    expect(screen.getByRole('button', { name: /Cliente/ })).toHaveTextContent('Cliente no identificado')
  })
})
