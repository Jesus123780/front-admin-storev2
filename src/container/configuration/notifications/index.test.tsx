import {
 fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import NotificationsSettings from './index'

const api = {
  userConsent: 'default' as NotificationPermission,
  pushNotificationSupported: true,
  isSubscribed: false,
  loading: false,
  error: null as Error | null,
  onClickEnablePushNotifications: jest.fn(async () => undefined),
  onClickShowLocalNotification: jest.fn(async () => undefined)
}
jest.mock('npm-pkg-hook', () => ({ usePushNotifications: () => api }))

describe('NotificationsSettings', () => {
  beforeEach(() => { Object.assign(api, { userConsent: 'default', pushNotificationSupported: true, isSubscribed: false, error: null }) })

  it('sin activar ofrece activar los avisos', () => {
    render(<NotificationsSettings />)
    expect(screen.getByRole('status').textContent).toBe('Desactivadas')
    fireEvent.click(screen.getByText('Activar avisos'))
    expect(api.onClickEnablePushNotifications).toHaveBeenCalled()
  })

  it('activadas permite enviar un aviso de prueba', () => {
    Object.assign(api, { userConsent: 'granted', isSubscribed: true })
    render(<NotificationsSettings />)
    expect(screen.getByRole('status').textContent).toBe('Activadas')
    fireEvent.click(screen.getByText('Enviar aviso de prueba'))
    expect(api.onClickShowLocalNotification).toHaveBeenCalled()
  })

  it('bloqueadas explica cómo reactivarlas y no ofrece botón', () => {
    Object.assign(api, { userConsent: 'denied' })
    render(<NotificationsSettings />)
    expect(screen.getByRole('status').textContent).toBe('Bloqueadas')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('en un navegador sin soporte lo dice', () => {
    Object.assign(api, { pushNotificationSupported: false })
    render(<NotificationsSettings />)
    expect(screen.getByRole('status').textContent).toBe('No disponible')
  })
})
