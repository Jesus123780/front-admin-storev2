import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'

import type { LicensePlanPrice, LicenseStatus } from '../setup/subscription/subscription'
import { PlansPage } from './PlansPage'

const mockPush = jest.fn()
const mockEnroll = jest.fn()
const mockRefetch = jest.fn()
const mockCheckout = jest.fn()
const mockAttempt = jest.fn()
const mockNotify = jest.fn()
let mockOwner = true
let mockStatus: LicenseStatus
let mockPlans: LicensePlanPrice[]
let mockSetup = { requiredComplete: false, dismissed: false }

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 's1' }],
  getDateFormatter: () => ({ formatLongDate: (iso: string) => iso })
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick: () => void, disabled?: boolean }) => <button disabled={disabled} onClick={onClick}>{children}</button>,
  Icon: () => null,
  getGlobalStyle: () => '',
  numberFormat: (n: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat('es-CO', { style: 'currency', ...options }).format(n)
}))
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: mockOwner }) }))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: (...args: unknown[]) => { mockNotify(...args) } }) }))
jest.mock('../../utils/session/accountLinks', () => ({ completeBrokerLicenseEnrollment: jest.fn().mockResolvedValue(undefined) }))
jest.mock('../../utils/session/identityBroker', () => ({ requestLicenseEnrollIdentity: (...args: unknown[]) => mockEnroll(...args) }))
jest.mock('../setup/queries', () => ({
  LICENSE_STATUS: 'status', LICENSE_PLANS: 'plans', STORE_SETUP_STATUS: 'setup', START_LICENSE_CHECKOUT: 'checkout', LICENSE_CHECKOUT_ATTEMPT: 'attempt'
}))
jest.mock('@apollo/client', () => ({
  useQuery: (query: string, options?: { skip?: boolean }) => {
    if (options?.skip) {return { data: undefined, refetch: mockRefetch }}
    if (query === 'status') {return { data: { licenseStatus: mockStatus }, refetch: mockRefetch }}
    if (query === 'plans') {return { data: { licensePlans: mockPlans }, loading: false }}
    return { data: { storeSetupStatus: mockSetup } }
  },
  useMutation: () => [mockCheckout],
  useLazyQuery: () => [mockAttempt]
}))

const trialing: LicenseStatus = {
  licensing: 'ENABLED', mode: 'ENFORCE', enrolled: true, state: 'TRIALING', commercialAllowed: true, salesBlocked: false, message: null,
  trialEndsAt: null, entitledUntil: new Date(Date.now() + 4.5 * 86_400_000).toISOString(), coverageEndsAt: null, planCode: null
}
const fresh: LicenseStatus = { ...trialing, enrolled: false, state: 'BLOCKED_NO_LICENSE', salesBlocked: true, entitledUntil: null }
const monthly: LicensePlanPrice = {
  priceId: 'm', planCode: 'p', planName: 'Todo incluido', label: 'Mensual', intervalUnit: 'MONTH', intervalCount: 1,
  amountCents: 2_990_000, currency: 'COP', monthlyEquivalentCents: 2_990_000, savingsCents: null
}
const annual: LicensePlanPrice = {
  ...monthly, priceId: 'a', label: 'Anual', intervalCount: 12, amountCents: 29_900_000, monthlyEquivalentCents: 2_491_667, savingsCents: 5_980_000
}

beforeEach(() => {
  jest.clearAllMocks()
  window.localStorage.clear()
  mockOwner = true
  mockStatus = fresh
  mockPlans = [monthly, annual]
  mockSetup = { requiredComplete: false, dismissed: false }
  mockEnroll.mockResolvedValue({ transactionId: 't', assertion: 'a' })
  mockRefetch.mockResolvedValue({ data: { licenseStatus: trialing } })
  mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt: { status: 'PENDING' } } })
})

describe('/plans', () => {
  it('primera vez: prueba gratis, anual destacado en el centro y mensual', () => {
    render(<PlansPage />)
    expect(screen.getAllByRole('heading', { level: 2 }).slice(0, 3).map(node => node.textContent)).toEqual(['Prueba gratis', 'Anual', 'Mensual'])
    expect(screen.getByText('Mayor ahorro')).toBeInTheDocument()
    expect(screen.getByText(/^En promedio, menos de \$\s?1\.000 al día$/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Elegir y pagar' })).toHaveLength(2)
  })

  describe('elegir un precio en la primera visita', () => {
    const checkout = { data: { startLicenseCheckout: { attemptId: 'n', url: 'https://checkout.wompi.co/p/?x=1', instructions: null } } }
    const chooseMonthly = () => {
      render(<PlansPage />)
      const buttons = screen.getAllByRole('button', { name: 'Elegir y pagar' })
      fireEvent.click(buttons[buttons.length - 1])
    }
    beforeEach(() => {
      mockCheckout.mockResolvedValue(checkout)
      jest.spyOn(window, 'open').mockReturnValue(null)
    })
    afterEach(() => { jest.restoreAllMocks() })

    it('activa y sigue al pago de ese precio; con ventana bloqueada deja el enlace', async () => {
      chooseMonthly()
      await waitFor(() => { expect(mockCheckout).toHaveBeenCalledWith({ variables: expect.objectContaining({ priceId: 'm' }) }) })
      expect(await screen.findByText(/Falta pagar tu plan/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Abrir la página de pago' })).toHaveAttribute('href', 'https://checkout.wompi.co/p/?x=1')
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('no cobra si la activación falla', async () => {
      mockEnroll.mockRejectedValue(new Error('cancelada'))
      chooseMonthly()
      await waitFor(() => { expect(mockNotify).toHaveBeenCalled() })
      expect(mockCheckout).not.toHaveBeenCalled()
    })

    it.each([
      ['desconocido para billing: lo reemplaza', 'NOT_FOUND', 1],
      ['en curso: no crea otro cobro', 'PENDING', 0]
    ])('intento guardado %s', async (_name, attemptStatus, charges) => {
      window.localStorage.setItem('pos:license-attempt:s1', JSON.stringify({ id: 'x', startedAt: Date.now(), url: null }))
      mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt: { status: attemptStatus } } })
      chooseMonthly()
      await waitFor(() => { expect(mockAttempt).toHaveBeenCalled() })
      await waitFor(() => { expect(screen.queryByText('Abriendo pago…')).toBeNull() })
      expect(mockCheckout).toHaveBeenCalledTimes(charges)
    })
  })

  it('un intento que billing no conoce se descarta y vuelve a permitir pagar', async () => {
    mockStatus = trialing
    mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt: { status: 'NOT_FOUND' } } })
    window.localStorage.setItem('pos:license-attempt:s1', JSON.stringify({ id: 'x', startedAt: Date.now() - 60_000, url: null }))
    render(<PlansPage />)
    await waitFor(() => { expect(screen.queryByText('Esperando la confirmación del pago…')).toBeNull() })
    screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(button => { expect(button).toBeEnabled() })
    expect(window.localStorage.getItem('pos:license-attempt:s1')).toBeNull()
  })

  it('pagado durante la prueba: no vuelve a ofrecer el pago', () => {
    mockStatus = { ...trialing, coverageEndsAt: new Date(Date.now() + 35 * 86_400_000).toISOString() }
    render(<PlansPage />)
    expect(screen.getByText('Tu plan está al día')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Planes disponibles' })).toBeNull()
    expect(screen.queryByText(/pasarela/)).toBeNull()
    expect(screen.getByText('Ventas, caja y arqueos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Elegir y pagar' })).toBeNull()
  })

  it.each([
    [false, '/setup'],
    [true, '/dashboard']
  ])('al activar la prueba continúa (setup completo: %s) a %s', async (requiredComplete, path) => {
    mockSetup = { requiredComplete, dismissed: false }
    render(<PlansPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar gratis' }))
    await waitFor(() => { expect(mockPush).toHaveBeenCalledWith(path) })
    expect(mockEnroll).toHaveBeenCalledWith('s1')
  })

  it('no avanza si la activación falla o la prueba ya se usó', async () => {
    mockRefetch.mockResolvedValue({ data: { licenseStatus: { ...trialing, state: 'BLOCKED_TRIAL_EXPIRED' } } })
    render(<PlansPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar gratis' }))
    await waitFor(() => { expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Comercio vinculado' })) })
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('con la prueba activa muestra los días que quedan y permite pagar', () => {
    mockStatus = trialing
    render(<PlansPage />)
    expect(screen.getByText('Te quedan 5 días de prueba')).toBeInTheDocument()
    expect(screen.queryByText('Empezar gratis')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Elegir y pagar' })).toHaveLength(2)
  })

  it('con un pago en curso guardado no permite pagar de nuevo', async () => {
    mockStatus = trialing
    window.localStorage.setItem('pos:license-attempt:s1', JSON.stringify({ id: 'x', startedAt: Date.now() - 60_000, url: null }))
    render(<PlansPage />)
    await waitFor(() => { expect(mockAttempt).toHaveBeenCalledWith({ variables: { attemptId: 'x' } }) })
    screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(button => { expect(button).toBeDisabled() })
    expect(screen.getByText('Esperando la confirmación del pago…')).toBeInTheDocument()
  })

  it('plan al día: sin botones de pago', () => {
    mockStatus = { ...trialing, state: 'ACTIVE' }
    render(<PlansPage />)
    expect(screen.queryByRole('button', { name: 'Elegir y pagar' })).toBeNull()
  })

  it('quien no es propietario no ve precios ni activa', () => {
    mockOwner = false
    render(<PlansPage />)
    expect(screen.getByText(/Solo el propietario/)).toBeInTheDocument()
    expect(screen.queryByText('Empezar gratis')).toBeNull()
  })
})
