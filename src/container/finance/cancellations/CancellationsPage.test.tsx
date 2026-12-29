import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import CancellationsPage from './CancellationsPage'

type View = Record<string, unknown> & { saleReference: string }

const requestFull = jest.fn()
const confirmExternal = jest.fn()
const withdrawPending = jest.fn()
const cancelUnpaid = jest.fn()
const requestManualReview = jest.fn()
const recoverStuck = jest.fn()
const verifyProvider = jest.fn()
const registerCreditNote = jest.fn()
const refresh = jest.fn()
const quoteCash = jest.fn()
const cashOptions = jest.fn()
const followUpsRefetch = jest.fn()
let view: View | null = null
let actorId = 'supervisor'
let isSuperAdmin = false
let canAudit = true
let denied = new Set<string>()
let followUps: unknown[] = []
const NOT_BILLED = { enabled: false, intent: null, adjustments: [], documents: [] }
let fiscalState: unknown = NOT_BILLED
/** Obligación de la nota de una devolución; por defecto, la de la cancelación en pantalla. */
const note = (over: Record<string, unknown> = {}) => ({ id: 'i-1', status: 'PENDING', sourceKind: 'REFUND', sourceId: 'r-1', environment: 'PRODUCTION', manualNoteAllowed: false, reasons: [], ...over })
const bill = (over: Record<string, unknown> = {}) => ({ id: 'd-1', docType: 'INVOICE', environment: 'PRODUCTION', number: 'FE1', status: 'ACCEPTED', contingency: false, reissuable: false, ...over })
let fiscalError: Error | undefined
const fiscalRefetch = jest.fn(() => Promise.resolve())

const product = (id: string, name: string, quantity: number) => ({ id, name, quantity, verified: false, choiceGroups: [], extras: [], adjustments: [] })
const line = (id: string, overrides: Record<string, unknown> = {}) =>
  ({ shoppingCartId: id, soldQuantity: 2, returnedQuantity: 0, pendingQuantity: 0, remainingQuantity: 2, ...overrides })
let lines: Record<string, ReturnType<typeof line>> = {}

const mockVersions: Record<string, string> = {}
// Contesta como el servidor: solo cuando la pantalla pregunta por una venta sin nada por devolver.
jest.mock('../../orders/view/components/ViewOrder/order-version-notice', () => ({
  useSaleVersions: (reference: string, settled: boolean) => ({ replacedBy: settled ? mockVersions[reference] ?? null : null, replaces: null })
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !denied.has(name) }) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useFitScrollParent'),
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds/useRefundCashOptions'),
  electronicRefundMinor: jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds').electronicRefundMinor,
  useStore: () => [{ idStore: 'store-1' }],
  isFiscalModuleMissing: (error?: Error) => /Cannot query field/.test(error?.message ?? ''),
  useFiscalSaleState: () => ({ state: fiscalState, loading: false, error: fiscalError, refetch: fiscalRefetch }),
  getDateFormatter: () => ({ toLocalYMD: () => '2026-12-04', formatDateTime: (value: string | null) => value ?? '—' }),
  useCashContext: () => ({ loading: false, error: undefined, data: { cashManagementContext: { storeId: 'store-1', enabled: true, canAudit, canRead: true, actorId, isSuperAdmin } } }),
  useSaleCancellation: (reference: string) => ({
    cancellation: reference && view?.saleReference === reference ? view : null,
    loading: false, error: undefined, busy: false, pendingAction: null, refresh,
    requestFull, confirmExternal, withdrawPending, cancelUnpaid, requestManualReview, recoverStuck, verifyProvider, registerCreditNote
  }),
  useSaleRefunds: () => ({ quoteCash, cashOptions }),
  useSaleRefundLines: (reference: string) => ({
    products: reference ? [product('line-1', 'Pizza', 2), product('line-2', 'Gaseosa', 1)] : [],
    lines: reference ? lines : {},
    summary: reference ? { remainingRefundableMinor: '3000000', originalRefundableMinor: '3000000' } : null,
    loading: false
  }),
  useSaleCancellationFollowUps: () => ({ followUps, loading: false, error: undefined, refetch: followUpsRefetch }),
  useSaleCancellationLedger: () => ({ rows: [], summary: null, loading: false, error: undefined, refetch: jest.fn() })
}))
// useFinancialLeaveGuard navega en cliente con el router de la app.
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('pkg-components', () => ({
  AwesomeModal: jest.requireActual('pkg-components/stories/molecules/Modal').AwesomeModal,
  Button: ({ children, primary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => <button {...props} data-primary={primary ? 'true' : undefined}>{children}</button>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  RefundProductList: jest.requireActual('pkg-components/stories/organisms/RefundProductList').RefundProductList,
  AlertInfo: jest.requireActual('pkg-components/stories/molecules/AlertInfo').AlertInfo,
  InputHooks: jest.requireActual('pkg-components/stories/molecules/Inputs/InputHooks/InputHooks').InputHooks,
  ...jest.requireActual('pkg-components/stories/molecules/Inputs/InputSelect.js/NewSelect'),
  SearchBar: jest.requireActual('pkg-components/stories/molecules/SearchBar').SearchBar,
  ProcessStepper: jest.requireActual('pkg-components/stories/molecules/ProcessStepper').ProcessStepper,
  AmountHighlight: jest.requireActual('pkg-components/stories/molecules/AmountHighlight').AmountHighlight,
  Stepper: jest.requireActual('pkg-components/stories/molecules/Stepper').Stepper,
  Checkbox: jest.requireActual('pkg-components/stories/atoms/Checkbox/Circular').Checkbox,
  CheckboxCube: jest.requireActual('pkg-components/stories/atoms/Checkbox').CheckboxCube,
  CollapsibleSection: jest.requireActual('pkg-components/stories/molecules/CollapsibleSection').CollapsibleSection,
  // El calendario real se prueba en pkg-components: aquí basta el contrato (etiqueta, fecha, onChange).
  InputDate: ({ label, date, disabled, onChange }: { label: string, date: Date | null, disabled?: boolean, onChange: (date: Date) => void }) =>
    <input aria-label={label} type='date' disabled={disabled} value={date?.toLocaleDateString('sv-SE') ?? ''}
      onChange={event => { onChange(new Date(`${event.target.value}T00:00:00`)) }} />,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Icon: () => null,
  FinancialLedger: ({ rows }: { rows: Array<{ key: string, label: string, value: string | null }> }) =>
    <dl>{rows.map(row => <div key={row.key} data-testid={`ledger-${row.key}`}>{row.label}: {row.value ?? '—'}</div>)}</dl>
}))
Element.prototype.scrollIntoView = jest.fn()

const base = (overrides: Partial<View> = {}): View => ({
  operationId: null, operationPhase: null, fiscalStatus: null, fiscalDocumentReference: null, fiscalIssuedAt: null,
  providerReference: null, providerAmountMinor: null, providerSettledAt: null, providerVerifiedAt: null,
  saleId: 's-1', saleReference: 'T-1', historicalState: 4, cancellationStatus: 'ELIGIBLE', commercialStatus: 'CONCLUIDA',
  canRequest: true, paymentKind: 'CARD', originalMerchandiseMinor: '3000000', originalCollectedMinor: '3000000',
  excludedChargesMinor: '0', confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: '3000000',
  verified: true, kardexVerified: true, cashVerified: true, providerVerified: false, issues: [], latestCancellationRefund: null, lines: [],
  ...overrides
})
const refund = (overrides: Record<string, unknown> = {}) => ({
  id: 'r-1', amountMinor: '3000000', status: 'PENDING_EXTERNAL', requestedBy: 'cashier', confirmedBy: null, ...overrides
})
const STORAGE = 'pos:financial-cancellation:attempt:store-1'

const notify = jest.fn()
const renderPage = () => render(<Context.Provider value={{ sendNotification: notify } as never}><CancellationsPage /></Context.Provider>)
const search = (reference = 'T-1') => {
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: reference } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement)
}
const button = (name: RegExp | string) => screen.getByRole('button', { name }) as HTMLButtonElement
const click = async (name: RegExp | string) => { await act(async () => { fireEvent.click(button(name)) }) }
const type = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const settle = async () => { await act(async () => { await new Promise(resolve => { setTimeout(resolve, 450) }) }) }
const ack = () => { fireEvent.click(screen.getByRole('checkbox', { name: /Revisé/ })) }

describe('CancellationsPage', () => {
  beforeEach(() => {
    view = base(); actorId = 'supervisor'; isSuperAdmin = false; canAudit = true; denied = new Set(); followUps = []; fiscalState = NOT_BILLED; fiscalError = undefined; fiscalRefetch.mockClear()
    lines = { 'line-1': line('line-1'), 'line-2': line('line-2', { soldQuantity: 1, remainingQuantity: 1, disabledDispositions: ['RESTOCK'] }) }
    delete mockVersions['T-1']
    window.sessionStorage.clear()
    window.history.replaceState(null, '', '/finance/cancellations')
    for (const mock of [requestFull, confirmExternal, withdrawPending, cancelUnpaid, requestManualReview, recoverStuck,
      verifyProvider, registerCreditNote, refresh, quoteCash, cashOptions, notify]) {mock.mockReset()}
    refresh.mockResolvedValue(null)
  })

  it('sin acceso de auditoría no permite consultar', () => {
    canAudit = false
    renderPage()
    expect(screen.getByText('Sin acceso a cancelaciones')).toBeTruthy()
    expect(button('Buscar venta').disabled).toBe(true)
  })

  it('tarjeta: exige motivo y revisión; envía cada línea una vez y guarda el intento antes de enviar', async () => {
    let storedDuringCall: string | null = null
    requestFull.mockImplementation(async () => { storedDuringCall = window.sessionStorage.getItem(STORAGE); return base({ operationPhase: 'PENDING_EXTERNAL' }) })
    renderPage(); search()
    expect(screen.getByText('Pizza')).toBeTruthy()
    const submit = button('Solicitar cancelación total')
    expect(submit.disabled).toBe(true)
    expect(screen.getByText(/Falta:/).textContent).toContain('Motivo')
    type('Motivo de la cancelación', 'Cliente desistió'); ack()
    expect(submit.disabled).toBe(false)
    await click('Solicitar cancelación total')
    expect(requestFull).toHaveBeenCalledTimes(1)
    const input = requestFull.mock.calls[0][0]
    expect(input).toMatchObject({ saleReference: 'T-1', reason: 'Cliente desistió', disposition: 'RESTOCK', cashSessionId: null, expectedCashMinor: null })
    // La línea que no admite reintegro va «sin stock gestionado» por defecto; nunca se envía un destino deshabilitado.
    expect(input.lineDispositions).toEqual([
      { shoppingCartId: 'line-1', disposition: 'RESTOCK' }, { shoppingCartId: 'line-2', disposition: 'NO_STOCK' }
    ])
    expect(JSON.parse(storedDuringCall ?? '{}').input.idempotencyKey).toBe(input.idempotencyKey)
    // Respuesta completa: se libera el intento.
    expect(window.sessionStorage.getItem(STORAGE)).toBeNull()
  })

  it('una respuesta perdida conserva el intento y «Reintentar» reenvía exactamente la misma clave', async () => {
    requestFull.mockRejectedValueOnce(new Error('Network down'))
    renderPage(); search()
    type('Motivo de la cancelación', 'Cliente desistió'); ack()
    await click('Solicitar cancelación total')
    expect(screen.getByText('Intento financiero pendiente de verificación')).toBeTruthy()
    expect((screen.getByLabelText('Motivo de la cancelación') as HTMLTextAreaElement).disabled).toBe(true)
    requestFull.mockResolvedValueOnce(base({ operationPhase: 'PENDING_EXTERNAL' }))
    await click('Reintentar con la misma solicitud')
    expect(requestFull).toHaveBeenCalledTimes(2)
    expect(requestFull.mock.calls[1][0]).toEqual(requestFull.mock.calls[0][0])
  })

  it('no permite cambiar de venta con un intento pendiente', async () => {
    window.sessionStorage.setItem(STORAGE, JSON.stringify({ action: 'cancelUnpaid', reference: 'T-1', input: { saleReference: 'T-1', reason: 'x', idempotencyKey: 'k-1' } }))
    renderPage()
    search('T-2')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Intento pendiente' }))
  })

  it('efectivo: usa la caja elegible y envía el efectivo cotizado por el servidor', async () => {
    view = base({ paymentKind: 'CASH' })
    cashOptions.mockResolvedValue([{ sessionId: 'cs-1', registerId: 'rg-1', registerName: 'Caja 1', eligible: true, reason: null,
      cashMinor: '3000000', sufficient: true, expectedBalanceMinor: null, balanceAfterMinor: null }])
    quoteCash.mockResolvedValue({ amountMinor: '3000000', cashMinor: '2995000', roundingMinor: '-5000', representable: true })
    requestFull.mockResolvedValue(base({ paymentKind: 'CASH', operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING' }))
    renderPage(); search()
    type('Motivo de la cancelación', 'Pedido duplicado'); ack()
    await settle(); await settle()
    expect(quoteCash).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'T-1', scope: 'FULL_REMAINING', cashSessionId: 'cs-1' }))
    expect(screen.getByText(/Entrega exactamente/).textContent).toMatch(/29\.950/)
    await click('Registrar cancelación en efectivo')
    expect(requestFull.mock.calls[0][0]).toMatchObject({ cashSessionId: 'cs-1', expectedCashMinor: '2995000' })
  })

  it('efectivo con propina: exige confirmar que la propina no se devuelve y envía ese importe exacto', async () => {
    view = base({ paymentKind: 'CASH', excludedChargesMinor: '500000',
      charges: { paymentKind: 'CASH', confirmedCollections: 1, pendingCollections: 0, appliedMinor: '3500000', settledMinor: '3500000',
        roundingMinor: '0', merchandiseMinor: '3000000', tipMinor: '500000', deliveryMinor: '0', unexplainedMinor: '0' } })
    cashOptions.mockResolvedValue([{ sessionId: 'cs-1', registerId: 'rg-1', registerName: 'Caja 1', eligible: true, reason: null,
      cashMinor: '3000000', sufficient: true, expectedBalanceMinor: null, balanceAfterMinor: null }])
    quoteCash.mockResolvedValue({ amountMinor: '3000000', cashMinor: '3000000', roundingMinor: '0', representable: true })
    requestFull.mockResolvedValue(base({ paymentKind: 'CASH', operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING' }))
    renderPage(); search()
    type('Motivo de la cancelación', 'Pedido duplicado'); ack()
    await settle(); await settle()
    expect(screen.getByText(/No se devuelve: propina/)).toBeTruthy()
    expect(button('Registrar cancelación en efectivo').disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /estos cargos se conservan/ }))
    await click('Registrar cancelación en efectivo')
    expect(requestFull.mock.calls[0][0]).toMatchObject({ cashSessionId: 'cs-1', expectedCashMinor: '3000000', retainedChargesMinor: '500000' })
  })

  it('superadmin (dueño): confirma la devolución que él mismo solicitó', () => {
    view = base({ canRequest: false, cancellationStatus: 'PENDING_EXTERNAL', operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', latestCancellationRefund: refund() })
    actorId = 'cashier'; isSuperAdmin = true
    renderPage(); search()
    expect(screen.getByRole('button', { name: 'Confirmar abono externo' })).toBeTruthy()
    expect(screen.queryByText(/Tú solicitaste esta devolución/)).toBeNull()
  })

  it('pendiente externa: quien la solicitó no puede confirmarla (dos personas)', () => {
    view = base({ canRequest: false, cancellationStatus: 'PENDING_EXTERNAL', operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', latestCancellationRefund: refund() })
    actorId = 'cashier'
    renderPage(); search()
    expect(screen.queryByRole('button', { name: 'Confirmar abono externo' })).toBeNull()
    expect(screen.getByText(/Tú solicitaste esta devolución/)).toBeTruthy()
  })

  it('pendiente externa: otro aprobador confirma con comprobante y constancia', async () => {
    view = base({ canRequest: false, cancellationStatus: 'PENDING_EXTERNAL', operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', latestCancellationRefund: refund() })
    confirmExternal.mockResolvedValue(base({ operationPhase: 'OPERATOR_CONFIRMED' }))
    renderPage(); search()
    type('Comprobante del abono', 'AUT-998')
    expect(button('Confirmar abono externo').disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /Verifiqué el abono/ }))
    await click('Confirmar abono externo')
    expect(confirmExternal).toHaveBeenCalledWith(expect.objectContaining({ refundId: 'r-1', externalReference: 'AUT-998', externallyVerified: true }))
  })

  it('pendiente externa sin comprobante (opcional): la constancia basta y se envía null', async () => {
    view = base({ canRequest: false, cancellationStatus: 'PENDING_EXTERNAL', operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', latestCancellationRefund: refund() })
    confirmExternal.mockResolvedValue(base({ operationPhase: 'OPERATOR_CONFIRMED' }))
    renderPage(); search()
    expect(button('Confirmar abono externo').disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /Verifiqué el abono/ }))
    await click('Confirmar abono externo')
    expect(confirmExternal).toHaveBeenCalledWith(expect.objectContaining({ refundId: 'r-1', externalReference: null, externallyVerified: true }))
  })

  it('conciliación con el proveedor: importe exacto del reembolso; quien confirmó no puede conciliar', async () => {
    view = base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', operationId: 'op-1', operationPhase: 'OPERATOR_CONFIRMED',
      latestCancellationRefund: refund({ status: 'CONFIRMED', confirmedBy: 'supervisor' }) })
    const { unmount } = renderPage(); search()
    expect(screen.getByText(/Tú confirmaste el abono/)).toBeTruthy()
    unmount()
    actorId = 'auditor'
    verifyProvider.mockResolvedValue(base({ operationPhase: 'PROVIDER_VERIFIED' }))
    renderPage(); search()
    type('Referencia del extracto', 'EXT-55')
    fireEvent.change(screen.getByLabelText('Fecha de liquidación'), { target: { value: '2026-01-15' } })
    await click(/Conciliar .* con el proveedor/)
    expect(verifyProvider).toHaveBeenCalledWith(
      { operationId: 'op-1', providerReference: 'EXT-55', settledAmountMinor: '3000000', settledAt: new Date('2026-01-15T12:00:00').toISOString() }, 'T-1')
  })

  it('venta mixta: el efectivo sale al confirmar y el proveedor solo responde por su parte', async () => {
    const legs = [{ paymentKind: 'CASH', amountMinor: '1000000' }, { paymentKind: 'DIGITAL_WALLET', amountMinor: '2000000' }]
    view = base({ canRequest: false, paymentKind: 'CASH', cancellationStatus: 'PENDING_EXTERNAL', operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', latestCancellationRefund: refund({ legs }) })
    actorId = 'auditor'
    const { unmount } = renderPage(); search()
    expect(screen.getByText(/Al confirmar salen además/).textContent).toMatch(/20\.000[\s\S]*10\.000/)
    unmount()
    view = base({ canRequest: false, paymentKind: 'CASH', cancellationStatus: 'FINANCIALLY_CANCELLED', operationId: 'op-1', operationPhase: 'OPERATOR_CONFIRMED',
      latestCancellationRefund: refund({ status: 'CONFIRMED', confirmedBy: 'supervisor', legs }) })
    verifyProvider.mockResolvedValue(base({ operationPhase: 'PROVIDER_VERIFIED' }))
    renderPage(); search()
    type('Referencia del extracto', 'EXT-56')
    fireEvent.change(screen.getByLabelText('Fecha de liquidación'), { target: { value: '2026-01-15' } })
    await click(/Conciliar .* con el proveedor/)
    expect(verifyProvider).toHaveBeenCalledWith(expect.objectContaining({ settledAmountMinor: '2000000' }), 'T-1')
  })

  it('nota crédito: registra número y fecha; no acepta fecha futura', async () => {
    view = base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', paymentKind: 'CASH', operationId: 'op-1',
      operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })
    registerCreditNote.mockResolvedValue(base({ fiscalStatus: 'CREDIT_NOTE_ISSUED' }))
    renderPage(); search()
    type('Número de la nota crédito', 'NC-0007')
    fireEvent.change(screen.getByLabelText('Fecha de emisión'), { target: { value: '2999-01-01' } })
    expect(screen.getByText('La fecha no puede ser futura.')).toBeTruthy()
    expect(button('Registrar nota crédito').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Fecha de emisión'), { target: { value: '2026-02-01' } })
    await click('Registrar nota crédito')
    expect(registerCreditNote).toHaveBeenCalledWith(expect.objectContaining({ operationId: 'op-1', documentReference: 'NC-0007' }), 'T-1')
  })

  it('nota crédito: explica qué es, dónde se emite, qué venta corrige y cuánto se devolvió', () => {
    view = base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', paymentKind: 'CASH', operationId: 'op-1',
      operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })
    renderPage(); search()
    expect(screen.getByText(/no la emite ni la envía a la DIAN/)).toBeTruthy()
    expect(screen.getByText('Venta que corrige').nextElementSibling?.textContent).toBe('T-1')
    expect(screen.getByText('Valor devuelto al cliente').nextElementSibling?.textContent).toMatch(/30[.,]000/)
    const guide = button(/Por qué la necesito/)
    expect(guide.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(guide)
    expect(guide.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/no inventes un número/)).toBeTruthy()
  })

  it('nota crédito de una venta facturada aquí: se expide sola, sin número que escribir', () => {
    const document = (overrides: Record<string, unknown>) => ({ id: 'd-1', docType: 'POS', environment: 'PRODUCTION', number: 'EPOS1', status: 'ACCEPTED', contingency: false, reissuable: false, ...overrides })
    fiscalState = { enabled: true, intent: null, adjustments: [note({ status: 'ISSUED' })],
      documents: [document({}), document({ id: 'd-2', docType: 'POS_ADJUSTMENT', number: 'NA7', status: 'UNCERTAIN' })] }
    view = base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', paymentKind: 'CASH', operationId: 'op-1',
      operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })
    renderPage(); search()
    expect(screen.getByText('NA7')).toBeTruthy()
    expect(screen.getByText('Consultando a la DIAN')).toBeTruthy()
    expect(screen.queryByLabelText('Número de la nota crédito')).toBeNull()
  })

  it('una nota de pruebas no sustituye el registro manual', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note({ status: 'ISSUED', environment: 'TEST' })],
      documents: [{ id: 'd-1', docType: 'POS', environment: 'TEST', number: 'SETP1', status: 'ACCEPTED', contingency: false, reissuable: false }] }
    view = base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', paymentKind: 'CASH', operationId: 'op-1',
      operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })
    renderPage(); search()
    expect(screen.getByLabelText('Número de la nota crédito')).toBeTruthy()
  })

  const awaitingNote = () => base({ canRequest: false, cancellationStatus: 'FINANCIALLY_CANCELLED', paymentKind: 'CASH', operationId: 'op-1',
    operationPhase: 'RECORDED_CASH', fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })

  it('sin saber si la venta se facturó aquí no ofrece el formulario ni lo niega: reintenta', async () => {
    fiscalState = null; fiscalError = new Error('red'); view = awaitingNote()
    renderPage(); search()
    expect(screen.getByText('No se pudo consultar si la venta se facturó desde aquí')).toBeTruthy()
    expect(screen.queryByLabelText('Número de la nota crédito')).toBeNull()
    expect(screen.queryByText(/no se facturó desde aquí/)).toBeNull()
    await click('Reintentar')
    expect(fiscalRefetch).toHaveBeenCalled()
  })

  it('sin permiso para consultar la facturación pide a alguien con acceso', () => {
    denied = new Set(['fiscalSaleState']); fiscalState = null; view = awaitingNote()
    renderPage(); search()
    expect(screen.getByText(/Pide a alguien con acceso a la facturación electrónica/)).toBeTruthy()
    expect(screen.queryByLabelText('Número de la nota crédito')).toBeNull()
    expect(screen.queryByText(/no se facturó desde aquí/)).toBeNull()
  })

  it('facturada aquí sin nota pendiente: dice la verdad, y tras registrar relee el estado fiscal', async () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note({ status: 'SKIPPED' })],
      documents: [{ id: 'd-1', docType: 'INVOICE', environment: 'PRODUCTION', number: 'FE1', status: 'ACCEPTED', contingency: false, reissuable: false }] }
    view = awaitingNote()
    registerCreditNote.mockRejectedValue(new Error('CANCELLATION_CREDIT_NOTE_AUTOMATIC'))
    renderPage(); search()
    expect(screen.getByText(/sí se facturó desde aquí, pero el sistema no tiene pendiente su nota/)).toBeTruthy()
    expect(screen.queryByText(/no se facturó desde aquí/)).toBeNull()
    type('Número de la nota crédito', 'NC-7')
    fireEvent.change(screen.getByLabelText('Fecha de emisión'), { target: { value: '2026-02-01' } })
    await click('Registrar nota crédito')
    expect(fiscalRefetch).toHaveBeenCalled()
  })

  const NOTE_FIELD = 'Número de la nota crédito'
  it('una nota en cola, aún sin ningún documento, no ofrece el formulario', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note()], documents: [] }; view = awaitingNote()
    renderPage(); search()
    expect(screen.getByText(/La nota se expide sola/)).toBeTruthy()
    expect(screen.getByText('Por expedir')).toBeTruthy()
    expect(screen.queryByLabelText(NOTE_FIELD)).toBeNull()
  })

  it('la nota de otra devolución de la venta no decide por esta', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note({ sourceId: 'otra', status: 'ISSUED' })], documents: [bill(), bill({ id: 'd-2', docType: 'CREDIT_NOTE', number: 'NC1' })] }
    view = awaitingNote()
    renderPage(); search()
    expect(screen.queryByText(/La nota se expide sola/)).toBeNull()
    expect(screen.getByLabelText(NOTE_FIELD)).toBeTruthy()
  })

  it('si el sistema no la va a expedir lo dice, enlaza la venta y permite registrarla', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note({ status: 'BLOCKED', manualNoteAllowed: true })], documents: [bill()] }; view = awaitingNote()
    renderPage(); search()
    expect(screen.getByText(/El sistema no va a expedir esta nota/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Abrir la venta para corregirla' }).getAttribute('href')).toBe('/orders/T-1')
    expect(screen.getByLabelText(NOTE_FIELD)).toBeTruthy()
  })

  it('una factura rechazada no cuenta como facturada aquí', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [], documents: [bill({ status: 'REJECTED' })] }; view = awaitingNote()
    renderPage(); search()
    expect(screen.getByText(/una factura rechazada no es válida ni admite nota/)).toBeTruthy()
    expect(screen.queryByText(/sí se facturó desde aquí/)).toBeNull()
  })

  it('sin identificar la devolución, con documentos en la venta, no ofrece el formulario', () => {
    fiscalState = { enabled: true, intent: null, adjustments: [note()], documents: [bill()] }
    view = { ...awaitingNote(), latestCancellationRefund: null }
    renderPage(); search()
    expect(screen.getByText('No se pudo identificar la devolución')).toBeTruthy()
    expect(screen.queryByLabelText(NOTE_FIELD)).toBeNull()
  })

  it('con un servidor sin el módulo conserva el registro manual', () => {
    fiscalState = null; fiscalError = new Error('Cannot query field "fiscalSaleState" on type "Query".'); view = awaitingNote()
    renderPage(); search()
    expect(screen.getByLabelText(NOTE_FIELD)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('nota crédito sin permiso: se explica, pero no se puede registrar', () => {
    denied = new Set(['confirmExternalSaleCancellation'])
    view = base({ canRequest: false, paymentKind: 'CASH', operationId: 'op-1', operationPhase: 'RECORDED_CASH',
      fiscalStatus: 'CREDIT_NOTE_PENDING', latestCancellationRefund: refund({ status: 'CONFIRMED' }) })
    renderPage(); search()
    expect(screen.getByText(/anula o corrige una factura/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Registrar nota crédito' })).toBeNull()
    expect(screen.getByText(/Un supervisor con permiso de aprobación debe registrar/)).toBeTruthy()
  })

  it('sin permiso de aprobación no ofrece acciones de seguimiento', () => {
    denied = new Set(['confirmExternalSaleCancellation'])
    view = base({ canRequest: false, operationId: 'op-1', operationPhase: 'OPERATOR_CONFIRMED', latestCancellationRefund: refund({ status: 'CONFIRMED', confirmedBy: 'x' }) })
    renderPage(); search()
    expect(screen.queryByRole('button', { name: /Conciliar/ })).toBeNull()
    expect(screen.getByText(/Un supervisor con permiso de aprobación debe conciliar/)).toBeTruthy()
  })

  it('pedido sin cobro: rechaza con motivo y confirmación', async () => {
    view = base({ canRequest: false, cancellationStatus: 'NOT_CONCLUDED', historicalState: 1 })
    cancelUnpaid.mockResolvedValue(base({ cancellationStatus: 'ORDER_REJECTED' }))
    renderPage(); search()
    type('Motivo de la cancelación', 'Cliente no llegó')
    fireEvent.click(screen.getByRole('checkbox', { name: /no fue cobrado/ }))
    await click('Rechazar pedido sin cobro')
    expect(cancelUnpaid).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'T-1', reason: 'Cliente no llegó' }))
  })

  it('la bandeja de pendientes abre la venta elegida', async () => {
    followUps = [{ operationId: 'op-9', saleReference: 'T-1', kind: 'CARD', phase: 'OPERATOR_CONFIRMED', fiscalStatus: 'NOT_EVALUATED',
      providerVerified: false, refundId: 'r-1', requestedAt: '2026-12-01T10:00:00.000Z', nextAction: 'VERIFY_PROVIDER' }]
    renderPage()
    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Pendientes' })) })
    expect(screen.getByText('Conciliar con el proveedor')).toBeTruthy()
    await click('Abrir la cancelación de T-1')
    expect(screen.getByText('Productos de la venta')).toBeTruthy()
  })

  it.each([
    ['ALREADY_REFUNDED', 'Ya devuelta'],
    ['FINANCIALLY_CANCELLED', 'Cancelada'],
    ['UNSUPPORTED_PAYMENT', 'Medio de pago no compatible'],
    ['PENDING_OTHER_REFUND', 'Otra devolución pendiente'],
    ['RECONCILIATION_REQUIRED', 'Requiere conciliación'],
    ['CHARGES_REQUIRE_MANUAL_RECONCILIATION', 'Diferencia en el cobro']
  ])('%s: muestra el estado, no ofrece cancelar ni mueve dinero', (status, label) => {
    view = base({ cancellationStatus: status, canRequest: false })
    renderPage(); search()
    expect(screen.getAllByText(label).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Solicitar cancelación total|Registrar cancelación en efectivo|Rechazar pedido/ })).toBeNull()
    expect(screen.getByText(/no puede cancelarse automáticamente/)).toBeTruthy()
    expect(requestFull).not.toHaveBeenCalled()
  })

  it('venta corregida: dice «Corregida» en vez de «Ya devuelta» y busca la venta real aquí mismo', async () => {
    mockVersions['T-1'] = 'T-1-V2'
    view = base({ cancellationStatus: 'ALREADY_REFUNDED', canRequest: false })
    renderPage(); search()
    expect(screen.getByText('Corregida')).toBeTruthy()
    expect(screen.queryByText('Ya devuelta')).toBeNull()
    expect(screen.queryByText(/no puede cancelarse automáticamente|no se puede cancelar automáticamente/)).toBeNull()
    expect(screen.getByText('Venta corregida en T-1-V2')).toBeTruthy()
    expect(screen.getByText(/La venta real es T-1-V2/)).toBeTruthy()
    view = base({ saleReference: 'T-1-V2' })
    await click('Buscar T-1-V2')
    expect(screen.getByLabelText<HTMLInputElement>('Referencia de venta').value).toBe('T-1-V2')
    expect(screen.getByRole('button', { name: 'Solicitar cancelación total' })).toBeTruthy()
  })

  it('no cancelable: la revisión manual exige motivo y detalle y no mueve dinero', async () => {
    view = base({ cancellationStatus: 'UNSUPPORTED_PAYMENT', canRequest: false, issues: ['CANCELLATION_PAYMENT_UNSUPPORTED'] })
    requestManualReview.mockResolvedValue(base({ cancellationStatus: 'UNSUPPORTED_PAYMENT', canRequest: false, operationPhase: 'NEEDS_REVIEW' }))
    renderPage(); search()
    expect(screen.getByText('La venta no tiene un único cobro confirmado (pagos mixtos o sin cobro).')).toBeTruthy()
    const submit = screen.getAllByRole('button', { name: 'Solicitar revisión manual' }).at(-1) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    type('Motivo de la cancelación', 'Pago mixto')
    expect(submit.disabled).toBe(true)
    type('Detalle para conciliación', 'Efectivo 20.000 y tarjeta 16.000')
    expect(submit.disabled).toBe(false)
    await act(async () => { fireEvent.click(submit) })
    expect(requestManualReview).toHaveBeenCalledTimes(1)
    expect(requestManualReview.mock.calls[0][0]).toMatchObject({ saleReference: 'T-1', reason: 'Pago mixto', details: 'Efectivo 20.000 y tarjeta 16.000' })
    expect(requestManualReview.mock.calls[0][0].idempotencyKey).toEqual(expect.any(String))
    expect(requestFull).not.toHaveBeenCalled()
  })

  it('en revisión manual: un supervisor la cierra solo con motivo y no se devuelve dinero', async () => {
    view = base({ cancellationStatus: 'RECONCILIATION_REQUIRED', canRequest: false, operationId: 'op-1', operationPhase: 'NEEDS_REVIEW' })
    recoverStuck.mockResolvedValue(base({ operationId: 'op-1', operationPhase: 'WITHDRAWN' }))
    renderPage(); search()
    const close = screen.getByRole('button', { name: 'Cerrar la revisión sin cancelar la venta' }) as HTMLButtonElement
    expect(close.disabled).toBe(true)
    type('Resultado de la revisión', ' Un solo cobro ')
    await act(async () => { fireEvent.click(close) })
    expect(recoverStuck.mock.calls).toEqual([[{ operationId: 'op-1', reason: 'Un solo cobro' }, 'T-1']])
    expect(requestFull).not.toHaveBeenCalled()
  })

  it('sin permiso de mover dinero: no ofrece revisión manual ni cancelación', () => {
    denied = new Set(['withdrawPendingSaleCancellation'])
    renderPage(); search()
    expect(screen.queryByText('Solicitar revisión manual')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Solicitar cancelación total' })).toBeNull()
    expect(screen.getByText('Se requieren permisos para mover y aprobar operaciones financieras.')).toBeTruthy()
  })

  it('con una operación en curso no ofrece una nueva solicitud ni revisión', () => {
    view = base({ canRequest: false, operationId: 'op-1', operationPhase: 'PENDING_EXTERNAL', cancellationStatus: 'PENDING_EXTERNAL' })
    renderPage(); search()
    expect(screen.queryByText('Solicitar revisión manual')).toBeNull()
    expect(screen.queryByText(/no puede cancelarse automáticamente/)).toBeNull()
  })
})
