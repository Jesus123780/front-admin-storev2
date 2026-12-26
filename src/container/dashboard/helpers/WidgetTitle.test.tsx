import { render, screen } from '@testing-library/react'
import React from 'react'

import { WidgetTitle } from './WidgetTitle'

jest.mock('pkg-components', () => ({ Icon: ({ icon }: { icon: string }) => <svg data-testid={icon} /> }))

describe('título de un widget', () => {
  it('la meta de ventas lleva el icono de medidor', () => {
    render(<WidgetTitle size={14} title='Meta de ventas' />)
    expect(screen.getByText('Meta de ventas')).toBeTruthy()
    expect(screen.getByTestId('IconGauge')).toBeTruthy()
  })

  it('los demás muestran solo el texto', () => {
    const { container } = render(<WidgetTitle size={14} title='Ventas del día' />)
    expect(container.innerHTML).toBe('Ventas del día')
  })
})
