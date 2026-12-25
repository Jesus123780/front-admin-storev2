import { fireEvent, render, screen } from '@testing-library/react'
import React from 'react'

import { ButtonsAction } from './index'

jest.mock('pkg-components', () => ({
  Icon: () => null,
  DropdownMenu: ({ options, onClose }: { options: Array<{ optionName: string, action: () => void }>, onClose: () => void }) => (
    <div role='menu'>
      {options.map(option => (
        <button key={option.optionName} onClick={() => { option.action(); onClose() }} role='menuitem' type='button'>{option.optionName}</button>
      ))}
    </div>
  )
}))
jest.mock('@/context/helpers', () => ({ MENU_OPTIONS: {} }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (operation: string) => !mockDenied.includes(operation) }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

let mockDenied: string[] = []

describe('ButtonsAction: menú de más acciones', () => {
  afterEach(() => { mockDenied = [] })
  const openMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Más acciones del comercio' }))
    return screen.getAllByRole('menuitem').map(item => item.textContent)
  }

  it('deja fuera del menú las prioritarias y pone eliminar al final', () => {
    render(React.createElement(ButtonsAction as React.ElementType))
    expect(openMenu()).toEqual(['Cargar desde Excel', 'Horarios', 'Mesas', 'Transferir propiedad', 'Eliminar comercio'])
  })

  it('ejecuta la acción elegida, cierra el menú y devuelve el foco', () => {
    const onDeleteStore = jest.fn()
    render(React.createElement(ButtonsAction as React.ElementType, { onDeleteStore }))
    openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar comercio' }))
    expect(onDeleteStore).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Más acciones del comercio' }))
  })

  it('sin permiso sobre una prioritaria, sube la siguiente disponible', () => {
    mockDenied = ['updateProductFoods', 'deleteStore', 'transferStoreOwnership']
    render(React.createElement(ButtonsAction as React.ElementType))
    expect(openMenu()).toEqual(['Horarios', 'Mesas'])
  })
})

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
