import { render, screen } from '@testing-library/react'
import React from 'react'

import { ButtonsAction } from './index'

jest.mock('pkg-components', () => ({ Icon: () => null }))
jest.mock('@/context/helpers', () => ({ MENU_OPTIONS: {} }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

describe('ButtonsAction: transferir propiedad', () => {
  const env = process.env as Record<string, string | undefined>
  const original = env.NODE_ENV
  afterEach(() => { env.NODE_ENV = original })

  it('no se ofrece en producción; las demás acciones siguen', () => {
    env.NODE_ENV = 'production'
    const actions = ButtonsAction as React.ElementType
    // React elige su versión al importarse: cambiar la variable aquí solo afecta a la pantalla.
    render(React.createElement(actions))
    expect(screen.queryByRole('button', { name: 'Transferir propiedad' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Eliminar comercio' })).toBeTruthy()
  })

  it('se ofrece fuera de producción', () => {
    render(React.createElement(ButtonsAction as React.ElementType))
    expect(screen.getByRole('button', { name: 'Transferir propiedad' })).toBeTruthy()
  })
})
