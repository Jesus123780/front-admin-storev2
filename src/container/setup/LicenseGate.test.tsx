import {
 act, render, screen
} from '@testing-library/react'

import { announceLicenseRequired } from '../../utils/license/licenseRequired'
import { queueSessionNotice } from '../../utils/session/sessionNotice'
import { LicenseGate } from './LicenseGate'
import { clearSetupRedirectFlags } from './steps'
import type { LicenseStatus } from './subscription/subscription'

const mockReplace = jest.fn()
const mockNotify = jest.fn()
let mockPath = '/dashboard'
let mockOwner = true
let mockStatus: LicenseStatus | undefined
let mockPoll: number | undefined

jest.mock('next/navigation', () => {
  const router = { replace: (...args: unknown[]) => { mockReplace(...args) } }
  return { usePathname: () => mockPath, useRouter: () => router }
})
jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatLongDate: () => '30 de diciembre' }) }))
jest.mock('pkg-components', () => ({
  Icon: () => null, getGlobalStyle: () => '', Text: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>
}))
jest.mock('./queries', () => ({ LICENSE_STATUS: 'status' }))
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: mockOwner, ready: true }) }))
jest.mock('../../context/Context', () => {
  const value = { sendNotification: (...args: unknown[]) => { mockNotify(...args) } }
  return { Context: jest.requireActual<typeof import('react')>('react').createContext(value) }
})
jest.mock('@apollo/client', () => ({
  useQuery: (_query: string, options: { skip: boolean, pollInterval: number }) => {
    mockPoll = options.pollInterval
    return { data: options.skip || !mockStatus ? undefined : { licenseStatus: mockStatus } }
  }
}))

const DAY = 86_400_000
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()
const trialing: LicenseStatus = {
  licensing: 'ENABLED', mode: 'ENFORCE', enrolled: true, state: 'TRIALING', commercialAllowed: true, salesBlocked: false, openWork: false, message: null,
  trialEndsAt: inDays(2.5), entitledUntil: inDays(2.5), coverageEndsAt: null, planCode: null
}
const none: LicenseStatus = { ...trialing, enrolled: false, state: 'BLOCKED_NO_LICENSE', commercialAllowed: false, salesBlocked: true, trialEndsAt: null, entitledUntil: null }
const ended: LicenseStatus = { ...trialing, state: 'BLOCKED_TRIAL_EXPIRED', commercialAllowed: false, salesBlocked: true, message: 'Tu prueba gratis terminó.', trialEndsAt: inDays(-1), entitledUntil: inDays(-1) }
const working: LicenseStatus = { ...none, openWork: true }

const show = () => render(<LicenseGate idStore='s1'><p>contenido</p></LicenseGate>)
const content = () => screen.queryByText('contenido')

beforeEach(() => {
  jest.clearAllMocks()
  window.sessionStorage.clear()
  mockPath = '/dashboard'
  mockOwner = true
  mockStatus = none
})

describe('LicenseGate', () => {
  it('sin plan, el dueño siempre vuelve a /plans, también tras salir y entrar de nuevo', () => {
    show().unmount()
    expect(mockReplace).toHaveBeenCalledWith('/plans')
    clearSetupRedirectFlags(window.sessionStorage)
    mockPath = '/products/create'
    show()
    expect(mockReplace).toHaveBeenCalledTimes(2)
    expect(content()).toBeNull()
  })

  it.each(['/plans', '/merchant'])('sin plan, %s sigue abierta', path => {
    mockPath = path
    show()
    expect(content()).toBeInTheDocument()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('sin plan, el empleado sabe quién lo resuelve y no se le envía a /plans', () => {
    mockOwner = false
    show()
    expect(screen.getByText('Este comercio aún no tiene un plan')).toBeInTheDocument()
    expect(content()).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it.each([
    ['OBSERVE', { ...none, mode: 'OBSERVE', salesBlocked: false }],
    ['sin suscripciones', { ...none, licensing: 'DISABLED', salesBlocked: false }],
    ['estado desconocido', undefined]
  ])('no retiene a nadie con %s', (_name, status) => {
    mockStatus = status
    show()
    expect(content()).toBeInTheDocument()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('con la prueba terminada deja las pantallas y avisa con el enlace', () => {
    mockStatus = ended
    show()
    expect(content()).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Elegir un plan' })).toHaveAttribute('href', '/plans')
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('sin internet para verificar no dice que el plan terminó', () => {
    mockStatus = { ...ended, state: 'LICENSE_UNVERIFIED' }
    show()
    expect(screen.queryByRole('link', { name: 'Elegir un plan' })).toBeNull()
  })

  it('dice los días de prueba una vez por inicio de sesión', () => {
    mockStatus = trialing
    show().unmount()
    show().unmount()
    expect(mockNotify).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Te quedan 3 días de prueba gratis' }))
    clearSetupRedirectFlags(window.sessionStorage)
    mockStatus = { ...trialing, entitledUntil: inDays(0.5) }
    show()
    expect(mockNotify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Te queda 1 día de prueba gratis' }))
  })

  it.each([
    ['ya pagó', { ...trialing, coverageEndsAt: inDays(30) }, true],
    ['acaba de activarla en esta sesión', none, true],
    ['es empleado', trialing, false]
  ])('no anuncia los días si %s', (_name, first, owner) => {
    mockOwner = owner
    mockStatus = first
    show().unmount()
    if (first === none) {
      mockStatus = trialing
      show()
    }
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it.each(['/dashboard', '/orders', '/products/create', '/configuration/profile'])('en prueba, el dueño ve los días que quedan en %s', path => {
    mockPath = path
    mockStatus = trialing
    show()
    expect(content()).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Te quedan 3 días de prueba gratis')
    expect(screen.getByRole('link', { name: 'Elegir un plan' })).toHaveAttribute('href', '/plans')
  })

  it.each([
    ['ya pagó', { ...trialing, coverageEndsAt: inDays(30) }, true, '/dashboard'],
    ['tiene plan activo', { ...trialing, state: 'ACTIVE' }, true, '/dashboard'],
    ['es empleado', trialing, false, '/dashboard'],
    ['está en /plans, que ya lo dice', trialing, true, '/plans']
  ])('no muestra la franja de prueba si %s', (_name, status, owner, path) => {
    mockPath = path
    mockOwner = owner
    mockStatus = status
    show()
    expect(content()).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('con la app quieta la cuenta baja sola y el último día avisa', () => {
    jest.useFakeTimers()
    try {
      mockStatus = { ...trialing, entitledUntil: inDays(1.5) }
      show()
      expect(screen.getByRole('status')).toHaveTextContent('Te quedan 2 días')
      expect(screen.getByRole('status')).toHaveClass('trial')
      act(() => { jest.advanceTimersByTime(DAY / 2 + 2_000) })
      expect(screen.getByRole('status')).toHaveTextContent('Te queda 1 día')
      expect(screen.getByRole('status')).not.toHaveClass('trial')
      act(() => { jest.advanceTimersByTime(DAY + 2_000) })
      expect(screen.queryByRole('status')).toBeNull()
    } finally { jest.useRealTimers() }
  })

  it('sin plan pero con trabajo abierto deja terminarlo, y al acabar vuelve a retener', () => {
    mockStatus = working
    const view = show()
    expect(content()).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Este comercio aún no tiene un plan. Termina de cobrar y cerrar lo que quedó abierto.')
    expect(screen.getByRole('link', { name: 'Elegir un plan' })).toHaveAttribute('href', '/plans')
    expect(mockReplace).not.toHaveBeenCalled()
    mockStatus = none
    view.rerender(<LicenseGate idStore='s1'><p>contenido</p></LicenseGate>)
    expect(content()).toBeNull()
    expect(mockReplace).toHaveBeenCalledWith('/plans')
  })

  it.each([['trabajo abierto', working], ['plan terminado', ended]])('con %s, el empleado sigue y sabe a quién avisar', (_name, status) => {
    mockOwner = false
    mockStatus = status
    show()
    expect(content()).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Avisa al propietario.')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each([['trabajo abierto', working], ['plan terminado', ended]])('en /plans no repite la franja con %s', (_name, status) => {
    mockPath = '/plans'
    mockStatus = status
    show()
    expect(content()).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it.each([
    ['sin plan', none, 15_000], ['con trabajo abierto', working, 15_000], ['en prueba', trialing, 300_000],
    ['plan terminado', ended, 300_000], ['OBSERVE', { ...none, mode: 'OBSERVE', salesBlocked: false }, 300_000], ['sin leer', undefined, 300_000]
  ])('vuelve a leer la licencia según haya quien espere un plan: %s', (_name, status, expected) => {
    mockStatus = status
    show()
    expect(mockPoll).toBe(expected)
  })

  it('cada inicio de sesión repite el aviso, aunque la sesión anterior venciera sin cerrar', () => {
    mockStatus = trialing
    show().unmount()
    show().unmount()
    expect(mockNotify).toHaveBeenCalledTimes(1)
    queueSessionNotice('login')
    show()
    expect(mockNotify).toHaveBeenCalledTimes(2)
  })

  it('cuenta los días hasta la fecha que muestra /plans', () => {
    mockStatus = { ...trialing, trialEndsAt: inDays(9) }
    show()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Te quedan 3 días de prueba gratis' }))
  })

  it('dice por qué se rechazó un cambio y deja de escuchar al salir', () => {
    mockStatus = ended
    const view = show()
    act(() => { announceLicenseRequired('Tu prueba gratis terminó.') })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Este comercio necesita un plan', description: 'Tu prueba gratis terminó.' }))
    view.unmount()
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    announceLicenseRequired('otra')
    jest.restoreAllMocks()
    expect(mockNotify).toHaveBeenCalledTimes(1)
  })
})
