import {
 fireEvent, render, screen, waitFor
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
jest.mock('pkg-components', () => ({
  ToggleSwitch: ({ ariaLabel, checked, disabled, onChange }: { ariaLabel: string, checked: boolean, disabled: boolean, onChange: (value: boolean) => void }) => (
    <input aria-label={ariaLabel} checked={checked} disabled={disabled} onChange={event => { onChange(event.target.checked) }} role='switch' type='checkbox' />
  )
}))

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

describe('NotificationsSettings en la aplicación de escritorio', () => {
  const kinds = { sales: true, refunds: true, cash: true, stock: true, payables: true, whatsapp: true }
  const bridge = {
    getState: jest.fn(async () => ({ supported: true, enabled: false, kinds })),
    setEnabled: jest.fn(async (enabled: boolean) => ({ supported: true, enabled, kinds })),
    setKind: jest.fn(async (kind: string, enabled: boolean) => ({ supported: true, enabled: true, kinds: { ...kinds, [kind]: enabled } })),
    notify: jest.fn(async () => true),
    test: jest.fn(async () => true),
    onOpen: jest.fn(() => () => undefined)
  }
  beforeEach(() => { Object.assign(window, { posNotices: bridge }) })
  afterEach(() => { Reflect.deleteProperty(window, 'posNotices') })

  it('activa los avisos nativos y permite probarlos sin usar Web Push', async () => {
    render(<NotificationsSettings />)
    await waitFor(() => { expect(screen.getByRole('status').textContent).toBe('Desactivados') })
    expect(screen.queryByText('Activar avisos')).toBeNull()
    fireEvent.click(screen.getByRole('switch'))
    await waitFor(() => { expect(screen.getByRole('status').textContent).toBe('Activados') })
    fireEvent.click(screen.getByText('Enviar aviso de prueba'))
    await waitFor(() => { expect(bridge.test).toHaveBeenCalled() })
  })

  it('apaga un tipo sin tocar los demás', async () => {
    bridge.getState.mockResolvedValueOnce({ supported: true, enabled: true, kinds })
    render(<NotificationsSettings />)
    fireEvent.click(await screen.findByRole('switch', { name: 'Stock bajo' }))
    await waitFor(() => { expect(screen.getByRole<HTMLInputElement>('switch', { name: 'Stock bajo' }).checked).toBe(false) })
    expect(bridge.setKind).toHaveBeenCalledWith('stock', false)
    expect(screen.getByRole<HTMLInputElement>('switch', { name: 'Ventas' }).checked).toBe(true)
  })

  it('si el aviso de prueba no se muestra, lo dice', async () => {
    bridge.getState.mockResolvedValueOnce({ supported: true, enabled: true, kinds })
    bridge.test.mockResolvedValueOnce(false)
    render(<NotificationsSettings />)
    fireEvent.click(await screen.findByText('Enviar aviso de prueba'))
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo mostrar')
  })
})
