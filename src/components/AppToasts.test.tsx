import { render, screen } from '@testing-library/react'
import React, { type ContextType } from 'react'

import { Context } from '../context/Context'
import type { ToastPlacement } from '../utils/preferences/userPreferences'
import { publishLinkAccess } from '../utils/routes/noticeLinks'
import { AppToasts } from './AppToasts'

jest.mock('pkg-components', () => ({
  ToastPosition: jest.requireActual('pkg-components').ToastPosition,
  Toast: ({ position, toastList }: { position: string, toastList: Array<{ link?: { text: string } | null }> }) => <output>{position}{toastList.map(toast => toast.link?.text ?? 'sin enlace').join()}</output>
}))
jest.mock('../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

const sendNotification = jest.fn()
const at = (toastPosition: ToastPlacement, messagesToast: unknown[] = []) => (
  <Context.Provider value={{ messagesToast, toastPosition, sendNotification } as unknown as ContextType<typeof Context>}>
    <AppToasts />
  </Context.Provider>
)

it('muestra los avisos en la posición del contexto y sigue sus cambios', () => {
  const { rerender } = render(at('bottom-right'))
  expect(screen.getByRole('status').textContent).toBe('bottom-right')

  rerender(at('top-left'))
  expect(screen.getByRole('status').textContent).toBe('top-left')
})

it('sin permiso para la pantalla de destino, el aviso sale sin enlace', () => {
  const notice = { title: 'Venta registrada', description: 'Venta T-1.', link: { text: 'Ver venta', href: '/orders/T-1' } }
  const { rerender } = render(at('top-left', [notice]))
  expect(screen.getByRole('status').textContent).toBe('top-leftVer venta')

  publishLinkAccess(() => false)
  rerender(at('top-left', [{ ...notice }]))
  expect(screen.getByRole('status').textContent).toBe('top-leftsin enlace')
  publishLinkAccess(null)
})
