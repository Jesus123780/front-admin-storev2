import { fireEvent, render, screen } from '@testing-library/react'

import QrPaymentsPage from './QrPaymentsPage'

const mockState = {
  store: { idStore: 's1' } as { idStore: string } | null,
  session: null as { id: string, status: string, openedBy: string } | null,
  operations: [] as string[],
  admin: {} as Record<string, unknown>
}
const mockUseWalletAdmin = jest.fn((_options: { canAudit: boolean }) => mockState.admin)
const previousWalletFlag = process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED

jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDateTime: () => 'hoy' }),
  useCashPOS: () => ({ session: mockState.session, access: { actorId: 'ana' } }),
  useFinancialPaymentMethods: () => ({ data: undefined, refetch: async () => undefined }),
  useStore: () => [mockState.store],
  useWalletAdmin: (options: { canAudit: boolean }) => mockUseWalletAdmin(options)
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => mockState.operations.includes(name), isOwner: false }) }))

const attempt = { id: 'a1', amountMinor: '100', status: 'APPROVED', qrValue: null, reference: 'R', transactionId: 'TX', unconfirmed: false, lastCode: null, createdAt: '' }
const paid = { id: 'c1', saleReference: 'T-1', status: 'OPEN', saleTotalMinor: '100', walletTotalMinor: '100', receivedMinor: '100', outstandingMinor: '0', saleId: null, problem: null, environment: 'QA', createdAt: '', attempt, attempts: [attempt], receipts: [] }
const button = (name: string) => screen.queryByRole('button', { name })

describe('Finanzas · página de cobros con QR', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = 'true'
    Object.assign(mockState, {
      store: { idStore: 's1' }, session: null, operations: [],
      admin: { setup: null, setupError: '', loading: false, pending: [paid], pendingError: '', incidents: [], incidentsError: '', running: '', retrySettlement: jest.fn(async () => ({ ok: true, data: true })) }
    })
  })
  afterEach(() => {
    if (previousWalletFlag === undefined) delete process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED
    else process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = previousWalletFlag
  })

  it('con la función apagada muestra un estado informativo sin consultar la API QR', () => {
    process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = 'false'
    mockUseWalletAdmin.mockClear()
    render(<QrPaymentsPage />)
    expect(screen.getByText('Esta función no está habilitada en esta versión.')).toBeInTheDocument()
    expect(mockUseWalletAdmin).not.toHaveBeenCalled()
  })

  it.each([
    ['sin caja', null, false], ['caja de otra persona', { id: 'k1', status: 'OPEN', openedBy: 'beto' }, false],
    ['caja propia cerrada', { id: 'k1', status: 'CLOSED', openedBy: 'ana' }, false], ['caja propia abierta', { id: 'k1', status: 'OPEN', openedBy: 'ana' }, true]
  ])('%s: registrar la venta pagada', (_name, session, enabled) => {
    mockState.session = session
    render(<QrPaymentsPage />)
    if (enabled) {expect(button('Registrar la venta')).toBeEnabled()} else {expect(button('Registrar la venta')).toBeDisabled()}
  })

  it('los permisos llegan a cada parte: sin auditoría no consulta incidencias ni ofrece aprobar', () => {
    const view = render(<QrPaymentsPage />)
    expect(mockUseWalletAdmin).toHaveBeenLastCalledWith({ canAudit: false })
    expect(button('No se puede registrar')).toBeNull()
    fireEvent.click(screen.getByText('Incidencias'))
    expect(document.body.textContent).toContain('No tienes permiso para ver las incidencias.')
    view.unmount()
    mockState.operations = ['walletIncidents', 'requestWalletReversal']
    render(<QrPaymentsPage />)
    expect(mockUseWalletAdmin).toHaveBeenLastCalledWith({ canAudit: true })
    expect(button('No se puede registrar')).toBeEnabled()
  })

  it('un fallo de consulta no se presenta como «no hay cobros»', () => {
    Object.assign(mockState.admin, { pending: [], pendingError: 'El servidor no respondió' })
    render(<QrPaymentsPage />)
    expect(document.body.textContent).toContain('El servidor no respondió')
    expect(document.body.textContent).not.toContain('No hay cobros por resolver')
  })

  it('un cobro cerrado con dinero por revisar cuenta como pendiente y su incidencia lleva la referencia', () => {
    mockState.operations = ['walletIncidents', 'requestWalletReversal']
    Object.assign(mockState.admin, {
      pending: [{ ...paid, status: 'COMPLETED', saleId: 'v1', attempts: [{ ...attempt, status: 'REVIEW' }] }],
      incidents: [{ id: 'e1', checkoutId: 'c1', attemptId: 'a1', kind: 'LATE_PAYMENT', detail: null, at: '' }]
    })
    render(<QrPaymentsPage />)
    expect(document.body.innerHTML).toContain('cobros por resolver')
    expect(button('Registrar la venta')).toBeNull()
    fireEvent.click(screen.getByText('Incidencias'))
    expect(screen.getByRole('article')).toHaveTextContent('T-1 · hoy')
  })

  it('sin comercio no consulta nada', () => {
    mockState.store = null
    render(<QrPaymentsPage />)
    expect(document.body.textContent).toContain('Selecciona un comercio.')
    expect(mockUseWalletAdmin).not.toHaveBeenCalled()
  })
})
