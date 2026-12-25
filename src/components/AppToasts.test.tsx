import { render, screen } from '@testing-library/react'
import React, { type ContextType } from 'react'

import { Context } from '../context/Context'
import type { ToastPlacement } from '../utils/preferences/userPreferences'
import { AppToasts } from './AppToasts'

jest.mock('pkg-components', () => ({
  ToastPosition: jest.requireActual('pkg-components').ToastPosition,
  Toast: ({ position }: { position: string }) => <output>{position}</output>
}))
jest.mock('../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

const sendNotification = jest.fn()
const at = (toastPosition: ToastPlacement) => (
  <Context.Provider value={{ messagesToast: [], toastPosition, sendNotification } as unknown as ContextType<typeof Context>}>
    <AppToasts />
  </Context.Provider>
)

it('muestra los avisos en la posición del contexto y sigue sus cambios', () => {
  const { rerender } = render(at('bottom-right'))
  expect(screen.getByRole('status').textContent).toBe('bottom-right')

  rerender(at('top-left'))
  expect(screen.getByRole('status').textContent).toBe('top-left')
})
