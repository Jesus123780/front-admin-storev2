import {
 act, fireEvent, render, screen, waitFor 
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
  getDateFormatter: () => ({ formatLongDate: (iso: string) => iso, formatTime: () => '7:39 p. m.' })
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
jest.mock('./RenewalSection', () => ({ RenewalSection: () => <p>renovación</p> }))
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
  licensing: 'ENABLED', mode: 'ENFORCE', enrolled: true, state: 'TRIALING', commercialAllowed: true, salesBlocked: false, openWork: false, message: null,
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

  it('sin plan y con bloqueo no ofrece «Decidir después»; en OBSERVE sí', () => {
    const { unmount } = render(<PlansPage />)
    expect(screen.queryByRole('button', { name: 'Decidir después' })).toBeNull()
    expect(screen.getByText(/Elige una opción para empezar/)).toBeInTheDocument()
    unmount()
    mockStatus = { ...fresh, mode: 'OBSERVE', salesBlocked: false }
    render(<PlansPage />)
    expect(screen.getByRole('button', { name: 'Decidir después' })).toBeInTheDocument()
  })

  it('sin plan pero con trabajo abierto deja volver a terminarlo', () => {
    mockStatus = { ...fresh, openWork: true }
    render(<PlansPage />)
    expect(screen.getByRole('button', { name: 'Decidir después' })).toBeInTheDocument()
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
    await waitFor(() => { expect(screen.queryByText('Termina el pago en tu navegador')).toBeNull() })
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
    expect(screen.getByText('renovación')).toBeInTheDocument()
  })

  it('la renovación solo aparece con un periodo pagado y para el propietario; soporte, siempre', () => {
    mockStatus = trialing
    const { unmount } = render(<PlansPage />)
    expect(screen.queryByText('renovación')).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Soporte' })).toBeInTheDocument()
    unmount()
    mockOwner = false
    mockStatus = { ...trialing, state: 'ACTIVE', coverageEndsAt: new Date(Date.now() + 35 * 86_400_000).toISOString() }
    render(<PlansPage />)
    expect(screen.queryByText('renovación')).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Soporte' })).toBeInTheDocument()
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
    expect(await screen.findByText('Tu pago está en proceso')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Elegir otro plan' })).toBeNull()
  })

  describe('enlace de pago sin usar', () => {
    const url = 'https://checkout.wompi.co/p/?reference=abc'
    const answer = (licenseCheckoutAttempt: object | null) => mockAttempt.mockResolvedValue({ data: licenseCheckoutAttempt ? { licenseCheckoutAttempt } : undefined })
    const open = async (outcome: object | null) => {
      mockStatus = trialing
      window.localStorage.setItem('pos:license-attempt:s1', JSON.stringify({ id: 'x', startedAt: Date.now() - 60_000, url }))
      answer(outcome)
      const view = render(<PlansPage />)
      await waitFor(() => { expect(mockAttempt).toHaveBeenCalled() })
      return view
    }
    const live = { status: 'CREATED', expiresAt: new Date(Date.now() + 3_000_000).toISOString() }

    it('muestra hasta cuándo sirve, sin la dirección en texto', async () => {
      await open(live)
      expect(await screen.findByText(/El enlace vence a las 7:39/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Abrir la página de pago' })).toHaveAttribute('href', url)
      expect(screen.queryByText(url)).toBeNull()
    })

    it.each([
      ['sin confirmación', live, /Aún no recibimos la confirmación/],
      ['sin respuesta del servicio', null, /No pudimos consultar el pago/]
    ])('«Ya pagué, verificar» siempre responde: %s', async (_name, outcome, message) => {
      await open(outcome)
      fireEvent.click(screen.getByRole('button', { name: 'Ya pagué, verificar' }))
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(mockAttempt).toHaveBeenCalledTimes(2)
    })

    it('vencido sin pago: lo dice y permite elegir plan', async () => {
      await open({ status: 'EXPIRED' })
      expect(await screen.findByText(/venció sin registrar un pago/)).toBeInTheDocument()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(button => { expect(button).toBeEnabled() })
      expect(window.localStorage.getItem('pos:license-attempt:s1')).toBeNull()
    })

    it('«Elegir otro plan» lo suelta solo si sigue sin pago', async () => {
      await open(live)
      fireEvent.click(await screen.findByRole('button', { name: 'Elegir otro plan' }))
      expect(await screen.findByText(/Paga solo en la página que se abra ahora/)).toBeInTheDocument()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(button => { expect(button).toBeEnabled() })
      expect(window.localStorage.getItem('pos:license-attempt:s1')).toBeNull()
      expect(screen.getByRole('status')).toHaveFocus()
    })

    it('el aviso del enlace anterior desaparece si ya no hay planes que elegir', async () => {
      const view = await open(live)
      fireEvent.click(await screen.findByRole('button', { name: 'Elegir otro plan' }))
      await screen.findByText(/Paga solo en la página/)
      mockStatus = { ...trialing, state: 'ACTIVE' }
      view.rerender(<PlansPage />)
      expect(screen.queryByText(/Paga solo en la página/)).toBeNull()
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('enlace vencido: ni enlace ni «Elegir otro plan»', async () => {
      await open({ status: 'CREATED', expiresAt: new Date(Date.now() - 1_000).toISOString() })
      expect(await screen.findByText('El enlace de pago venció')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Abrir la página de pago' })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Elegir (otro|un) plan/ })).toBeNull()
    })

    it('«Elegir otro plan» no lo suelta si el enlace venció mientras se verificaba', async () => {
      await open(live)
      const button = await screen.findByRole('button', { name: 'Elegir otro plan' })
      answer({ status: 'CREATED', expiresAt: new Date(Date.now() - 1_000).toISOString() })
      fireEvent.click(button)
      expect(await screen.findByText('El enlace de pago venció')).toBeInTheDocument()
      await waitFor(() => { expect(screen.getByRole('button', { name: 'Ya pagué, verificar' })).toBeEnabled() })
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(node => { expect(node).toBeDisabled() })
      expect(window.localStorage.getItem('pos:license-attempt:s1')).toContain('"x"')
    })

    it('sin confirmar por la pasarela: recomienda soporte y deja elegir plan de forma explícita', async () => {
      await open({ status: 'UNKNOWN' })
      expect(await screen.findByText(/Escribe a soporte antes de pagar de nuevo/)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Abrir la página de pago' })).toBeNull()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(node => { expect(node).toBeDisabled() })
      fireEvent.click(screen.getByRole('button', { name: 'Elegir un plan de todas formas' }))
      expect(await screen.findByText(/Si soporte confirma el pago anterior/)).toBeInTheDocument()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(node => { expect(node).toBeEnabled() })
      expect(window.localStorage.getItem('pos:license-attempt:s1')).toBeNull()
    })

    it('«Elegir otro plan» no salta la advertencia si el pago pasó a revisión', async () => {
      await open(live)
      const button = await screen.findByRole('button', { name: 'Elegir otro plan' })
      answer({ status: 'UNKNOWN' })
      fireEvent.click(button)
      expect(await screen.findByText(/Escribe a soporte antes de pagar de nuevo/)).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Elegir un plan de todas formas' })).toBeEnabled()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(node => { expect(node).toBeDisabled() })
    })

    it('«Ya pagué, verificar» muestra el motivo que da el servidor', async () => {
      await open(live)
      mockAttempt.mockResolvedValue({ data: undefined, error: { graphQLErrors: [{ message: 'No hay conexión con el servicio de suscripciones' }] } })
      fireEvent.click(screen.getByRole('button', { name: 'Ya pagué, verificar' }))
      expect(await screen.findByText('No pudimos consultar el pago: No hay conexión con el servicio de suscripciones')).toBeInTheDocument()
    })

    it('«Elegir otro plan» no lo suelta si el banco ya tiene el pago', async () => {
      await open(live)
      const button = await screen.findByRole('button', { name: 'Elegir otro plan' })
      answer({ status: 'PENDING' })
      fireEvent.click(button)
      expect(await screen.findByText('Tu pago está en proceso')).toBeInTheDocument()
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(node => { expect(node).toBeDisabled() })
    })

    it('al volver a la ventana consulta de inmediato', async () => {
      await open(live)
      await screen.findByText(/El enlace vence a las/)
      answer({ status: 'APPROVED', licenseRenewed: true })
      fireEvent.focus(window)
      expect(await screen.findByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
    })
  })

  describe('pago rechazado por el servidor', () => {
    const popup = { close: jest.fn(), opener: null, location: { replace: jest.fn() } }
    beforeEach(() => { jest.spyOn(window, 'open').mockReturnValue(popup as unknown as Window) })
    afterEach(() => { jest.restoreAllMocks() })

    it('muestra el motivo, cierra la ventana y actualiza el plan', async () => {
      mockStatus = trialing
      const message = 'Tu pago anterior ya fue aprobado. No pagues de nuevo.'
      mockCheckout.mockResolvedValue({ data: null, errors: [{ message }] })
      render(<PlansPage />)
      fireEvent.click(screen.getAllByRole('button', { name: 'Elegir y pagar' })[0])
      await waitFor(() => { expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo iniciar el pago', description: message })) })
      expect(mockRefetch).toHaveBeenCalledTimes(1)
      expect(popup.close).toHaveBeenCalledTimes(1)
      expect(window.localStorage.getItem('pos:license-attempt:s1')).toBeNull()
    })
  })

  describe('seguimiento en el tiempo', () => {
    const KEY = 'pos:license-attempt:s1'
    const answer = (licenseCheckoutAttempt: object) => mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt } })
    const pass = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms) }) }
    const save = (id: string, startedAt = Date.now()) => { window.localStorage.setItem(KEY, JSON.stringify({ id, startedAt, url: 'https://checkout.wompi.co/p/?x=1' })) }
    const saved = () => (JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { id: string } | null)?.id
    /** Next answer, delivered by hand. */
    const hold = () => {
      let deliver: (attempt: object) => void = () => undefined
      mockAttempt.mockReturnValueOnce(new Promise(resolve => { deliver = attempt => { resolve({ data: { licenseCheckoutAttempt: attempt } }) } }))
      return async (attempt: object) => { await act(async () => { deliver(attempt); await Promise.resolve() }) }
    }
    const verify = () => { fireEvent.click(screen.getByRole('button', { name: 'Ya pagué, verificar' })) }
    const approvals = () => mockNotify.mock.calls.filter(([notice]) => (notice as { title: string }).title === 'Pago aprobado')

    beforeEach(() => {
      jest.useFakeTimers()
      jest.spyOn(window, 'open').mockReturnValue(null)
      mockStatus = trialing
      answer({ status: 'CREATED' })
    })
    afterEach(() => {
      jest.useRealTimers()
      jest.restoreAllMocks()
    })

    it('consulta cada 5 s y se detiene al aprobarse, con un solo aviso', async () => {
      save('x')
      render(<PlansPage />)
      await pass(5_000)
      expect(mockAttempt).toHaveBeenCalledTimes(1)
      await pass(5_000)
      expect(mockAttempt).toHaveBeenCalledTimes(2)
      answer({ status: 'APPROVED', licenseRenewed: true })
      await pass(5_000)
      expect(screen.getByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
      await pass(3_600_000)
      fireEvent.focus(window)
      await pass(0)
      expect(mockAttempt).toHaveBeenCalledTimes(3)
      expect(approvals()).toHaveLength(1)
    })

    it('aprobado al verificar con una consulta en curso: un solo aviso y sin más consultas', async () => {
      save('x')
      render(<PlansPage />)
      const deliverPoll = hold()
      await pass(5_000)
      const deliverCheck = hold()
      verify()
      await deliverCheck({ status: 'APPROVED', licenseRenewed: true })
      await deliverPoll({ status: 'CREATED' })
      expect(screen.getByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
      await pass(3_600_000)
      expect(mockAttempt).toHaveBeenCalledTimes(2)
      expect(approvals()).toHaveLength(1)
    })

    it('dos respuestas de aprobado avisan una sola vez', async () => {
      save('x')
      render(<PlansPage />)
      const deliverCheck = hold()
      verify()
      answer({ status: 'APPROVED', licenseRenewed: true })
      await pass(5_000)
      await deliverCheck({ status: 'APPROVED', licenseRenewed: true })
      expect(approvals()).toHaveLength(1)
    })

    it('una respuesta lenta no deshace el pago ya aprobado', async () => {
      save('x')
      render(<PlansPage />)
      const deliverCheck = hold()
      verify()
      answer({ status: 'APPROVED', licenseRenewed: true })
      await pass(5_000)
      await deliverCheck({ status: 'CREATED' })
      expect(screen.getByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
    })

    it('sin confirmar por la pasarela: no consulta por tiempo, sí al volver', async () => {
      save('x')
      answer({ status: 'UNKNOWN' })
      render(<PlansPage />)
      await pass(5_000)
      await pass(3_600_000)
      expect(mockAttempt).toHaveBeenCalledTimes(1)
      answer({ status: 'APPROVED', licenseRenewed: true })
      fireEvent.focus(window)
      await pass(0)
      expect(mockAttempt).toHaveBeenCalledTimes(2)
      expect(screen.getByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
    })

    it('la respuesta de «verificar» se quita cuando el pago cambia de estado', async () => {
      save('x')
      render(<PlansPage />)
      verify()
      await pass(0)
      expect(screen.getByText(/Aún no recibimos la confirmación/)).toBeInTheDocument()
      await pass(5_000)
      expect(screen.getByText(/Aún no recibimos la confirmación/)).toBeInTheDocument()
      answer({ status: 'PENDING' })
      await pass(5_000)
      expect(screen.getByText('Tu pago está en proceso')).toBeInTheDocument()
      expect(screen.queryByText(/Aún no recibimos la confirmación/)).toBeNull()
    })

    const saveLive = (extra: object = {}) => {
      window.localStorage.setItem(KEY, JSON.stringify({
        id: 'x', startedAt: Date.now() - 60_000, url: null, expiresAt: new Date(Date.now() + 600_000).toISOString(), ...extra
      }))
    }
    const buyButtons = () => screen.getAllByRole('button', { name: 'Elegir y pagar' })
    const acceptCheckout = () => mockCheckout.mockResolvedValue({ data: { startLicenseCheckout: { attemptId: 'y', url: 'https://checkout.wompi.co/p/?y=1', expiresAt: null, instructions: null } } })

    it('guarda el pago antes de abrir la página aunque el dueño ya no esté en la pantalla', async () => {
      let accept: (value: object) => void = () => undefined
      mockCheckout.mockReturnValue(new Promise(resolve => { accept = resolve }))
      let savedOnOpen: string | undefined
      const popup = { close: jest.fn(), opener: null, location: { replace: jest.fn(() => { savedOnOpen = saved() }) } }
      jest.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
      const view = render(<PlansPage />)
      fireEvent.click(buyButtons()[0])
      view.unmount()
      accept({ data: { startLicenseCheckout: { attemptId: 'y', url: 'https://checkout.wompi.co/p/?y=1', expiresAt: null, instructions: null } } })
      await pass(0)
      expect(popup.location.replace).toHaveBeenCalledWith('https://checkout.wompi.co/p/?y=1')
      expect(savedOnOpen).toBe('y')
      expect(saved()).toBe('y')
    })

    it.each(['DECLINED', 'ERROR'])('%s: se sigue despacio y el reintento aprobado se refleja', async status => {
      saveLive()
      answer({ status })
      render(<PlansPage />)
      await pass(0)
      expect(saved()).toBe('x')
      buyButtons().forEach(button => { expect(button).toBeEnabled() })
      const asked = mockAttempt.mock.calls.length
      await pass(29_000)
      expect(mockAttempt).toHaveBeenCalledTimes(asked)
      answer({ status: 'PENDING' })
      await pass(1_000)
      expect(screen.getByText('Tu pago está en proceso')).toBeInTheDocument()
      buyButtons().forEach(button => { expect(button).toBeDisabled() })
      answer({ status: 'APPROVED', licenseRenewed: true })
      await pass(5_000)
      expect(screen.getByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
      expect(approvals()).toHaveLength(1)
      expect(saved()).toBeUndefined()
    })

    it('rechazado: consulta al volver y se suelta 2 min después de vencer el enlace', async () => {
      saveLive()
      answer({ status: 'DECLINED' })
      render(<PlansPage />)
      await pass(0)
      const asked = mockAttempt.mock.calls.length
      fireEvent.focus(window)
      await pass(0)
      expect(mockAttempt).toHaveBeenCalledTimes(asked + 1)
      await pass(719_000)
      expect(saved()).toBe('x')
      await pass(1_000)
      expect(saved()).toBeUndefined()
      mockAttempt.mockClear()
      await pass(3_600_000)
      expect(mockAttempt).not.toHaveBeenCalled()
    })

    it('pagar tras un rechazo crea un pago nuevo que sustituye al rechazado', async () => {
      saveLive()
      answer({ status: 'DECLINED' })
      render(<PlansPage />)
      await pass(0)
      acceptCheckout()
      answer({ status: 'CREATED' })
      fireEvent.click(buyButtons()[0])
      await pass(0)
      expect(mockCheckout).toHaveBeenCalledTimes(1)
      expect(saved()).toBe('y')
      expect(screen.getByRole('link', { name: 'Abrir la página de pago' })).toHaveAttribute('href', 'https://checkout.wompi.co/p/?y=1')
    })

    it('primera visita con un rechazado guardado: activa y crea un pago nuevo', async () => {
      mockStatus = fresh
      saveLive({ status: 'DECLINED' })
      answer({ status: 'DECLINED' })
      acceptCheckout()
      render(<PlansPage />)
      fireEvent.click(buyButtons()[0])
      await pass(0)
      expect(mockCheckout).toHaveBeenCalledTimes(1)
      expect(saved()).toBe('y')
    })

    it.each([
      ['en el banco', 'PENDING', 'Tu pago está en proceso'],
      ['recibido sin activar', 'APPROVED', 'Pago recibido']
    ])('al recargar, un pago %s no vuelve a ofrecer el enlace', async (_name, status, title) => {
      const url = 'https://checkout.wompi.co/p/?x=1'
      saveLive({ url })
      mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt: { status, licenseRenewed: status === 'APPROVED' ? false : null } } })
      const { unmount } = render(<PlansPage />)
      expect(await screen.findByText(title)).toBeInTheDocument()
      unmount()
      mockAttempt.mockReturnValue(new Promise(() => undefined))
      render(<PlansPage />)
      expect(screen.getByText(title)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Abrir la página de pago' })).toBeNull()
      buyButtons().forEach(button => { expect(button).toBeDisabled() })
    })

    it('al recargar, un pago recibido se vuelve a consultar una vez', async () => {
      saveLive({ status: 'APPROVED' })
      mockAttempt.mockResolvedValue({ data: { licenseCheckoutAttempt: { status: 'APPROVED', licenseRenewed: true } } })
      render(<PlansPage />)
      expect(await screen.findByText('Pago aprobado. Tu plan quedó activo.')).toBeInTheDocument()
      expect(mockAttempt).toHaveBeenCalledTimes(1)
    })

    it('al recargar, un rechazado no bloquea los planes aunque no haya respuesta', () => {
      saveLive({ status: 'DECLINED' })
      mockAttempt.mockReturnValue(new Promise(() => undefined))
      render(<PlansPage />)
      expect(screen.getByText(/El pago fue rechazado/)).toBeInTheDocument()
      buyButtons().forEach(button => { expect(button).toBeEnabled() })
    })

    it('al recargar, un rechazado con el enlace vencido se olvida', () => {
      saveLive({ status: 'DECLINED', expiresAt: new Date(Date.now() - 120_000).toISOString() })
      render(<PlansPage />)
      expect(screen.queryByText(/El pago fue rechazado/)).toBeNull()
      expect(saved()).toBeUndefined()
    })

    it('enlace vencido sin resultado: a los 5 min permite elegir otro plan, aunque nadie responda', async () => {
      saveLive({ startedAt: Date.now(), expiresAt: new Date(Date.now() + 1_000).toISOString() })
      mockAttempt.mockResolvedValue({ data: undefined })
      render(<PlansPage />)
      await pass(1_000)
      expect(screen.getByText('El enlace de pago venció')).toBeInTheDocument()
      await pass(299_000)
      expect(screen.queryByRole('button', { name: /^Elegir (otro|un) plan/ })).toBeNull()
      // Between polls: only the clock can bring it up.
      mockAttempt.mockReturnValue(new Promise(() => undefined))
      await pass(1_000)
      answer({ status: 'CREATED' })
      fireEvent.click(screen.getByRole('button', { name: 'Elegir otro plan' }))
      await pass(0)
      buyButtons().forEach(button => { expect(button).toBeEnabled() })
      expect(saved()).toBeUndefined()
    })

    it('una respuesta tardía del pago anterior no toca el nuevo', async () => {
      save('x')
      render(<PlansPage />)
      const deliverOld = hold()
      verify()
      answer({ status: 'EXPIRED' })
      await pass(5_000)
      mockCheckout.mockResolvedValue({ data: { startLicenseCheckout: { attemptId: 'y', url: 'https://checkout.wompi.co/p/?y=1', expiresAt: null, instructions: null } } })
      fireEvent.click(screen.getAllByRole('button', { name: 'Elegir y pagar' })[0])
      await pass(0)
      expect(screen.getByRole('button', { name: 'Ya pagué, verificar' })).toBeEnabled()
      await deliverOld({ status: 'APPROVED', licenseRenewed: true })
      expect(screen.getByRole('link', { name: 'Abrir la página de pago' })).toHaveAttribute('href', 'https://checkout.wompi.co/p/?y=1')
      expect(approvals()).toHaveLength(0)
      expect(saved()).toBe('y')
    })

    it('una respuesta tardía de un pago descartado no bloquea los planes', async () => {
      save('x')
      render(<PlansPage />)
      const deliverOld = hold()
      verify()
      answer({ status: 'NOT_FOUND' })
      await pass(5_000)
      await deliverOld({ status: 'CREATED' })
      screen.getAllByRole('button', { name: 'Elegir y pagar' }).forEach(button => { expect(button).toBeEnabled() })
    })

    it.each([
      ['vencido', { status: 'EXPIRED' }],
      ['desconocido', { status: 'NOT_FOUND' }],
      ['cobrado sin activar', { status: 'APPROVED', licenseRenewed: false }]
    ])('dos pestañas: el pago viejo %s conserva el nuevo de la otra', async (_name, outcome) => {
      save('x', Date.now() - 1_000)
      render(<PlansPage />)
      save('y')
      answer(outcome)
      await pass(5_000)
      expect(mockAttempt).toHaveBeenCalledWith({ variables: { attemptId: 'x' } })
      expect(saved()).toBe('y')
    })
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
