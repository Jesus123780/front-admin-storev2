import {
  act, fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import RefundsPage from './RefundsPage'

// Clasificador real de npm-pkg-hook (el paquete se sustituye por un mock en Jest).
const errors = jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds/errors')

type Line = { refundableMinor?: string, disabledDispositions?: string[], dispositionHint?: string, restockBlockedReason?: string, shoppingCartId: string, soldQuantity: number, returnedQuantity: number, pendingQuantity: number, remainingQuantity: number, blockedReason?: string }
type CashOption = {
  sessionId: string, registerId: string, registerName: string | null, eligible: boolean, reason: string | null, cashMinor: string,
  sufficient: boolean | null, expectedBalanceMinor: string | null, balanceAfterMinor: string | null
}

const request = jest.fn()
const quoteCash = jest.fn()
const quoteSelection = jest.fn()
const cashOptions = jest.fn()
const findRefundByKey = jest.fn()
const confirmExternal = jest.fn()
const cancelRefund = jest.fn()
const refresh = jest.fn()
const accountingRefetch = jest.fn(async () => undefined)
let busy = false
let paymentKind = 'CARD'
let refunds: Array<{ id: string, amountMinor: string, status: string, reason: string, cashSessionId: string | null, requestedBy?: string }> = []
let actorId: string | null = null
let isSuperAdmin = false
let denied = new Set<string>()
let lines: Record<string, Line> = {}
let accounting: Record<string, unknown> | null = null
let previewRefundable = '2000000'
let pendingRefundId: string | null = null
let summary: { remainingRefundableMinor: string, originalRefundableMinor: string } | null = null
let evidence: { data?: { getSalePaymentEvidence: unknown[] }, error?: Error } = {}
const evidenceHook = jest.fn()
const product = (id: string, name: string, quantity: number) => ({ id, name, quantity, verified: false, choiceGroups: [], extras: [], adjustments: [] })
let products = [product('line-1', 'Pizza', 2)]
let pendingList: Array<{ id: string, saleId: string, saleReference: string, amountMinor: string, reason: string, requestedBy: string, requestedAt: string, ageDays: number }> = []
const pendingHook = jest.fn()

const mockVersions: Record<string, string> = {}
// Contesta como el servidor: solo cuando la pantalla pregunta por una venta sin nada por devolver.
jest.mock('../../orders/view/components/ViewOrder/order-version-notice', () => ({
  useSaleVersions: (reference: string, settled: boolean) => ({ replacedBy: settled ? mockVersions[reference] ?? null : null, replaces: null })
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !denied.has(name), can: () => !denied.has('employees') }) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href, className }: { children: React.ReactNode, href: string, className?: string }) => <a href={href} className={className}>{children}</a> }))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds/useRefundCashOptions'),
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useSaleRefunds/errors'),
  getDateFormatter: () => ({ formatDateTime: (value: string | null) => value === null ? '—' : `fecha:${value}` }),
  useSaleRefunds: (reference: string) => ({
    preview: reference ? { saleReference: reference, saleId: 's-1', paymentKind, merchandiseNetMinor: '3000000', refundableMerchandiseMinor: previewRefundable, lines: [], pendingRefundId } : null,
    refunds,
    busy,
    loading: false,
    error: undefined,
    refresh,
    quoteCash,
    quote: quoteSelection,
    cashOptions,
    findRefundByKey,
    request,
    confirmExternal,
    cancel: cancelRefund
  }),
  useSaleRefundLines: (reference: string) => ({ products: reference ? products : [], lines: reference ? lines : {}, summary: reference ? summary : null, loading: false, error: undefined }),
  useSaleRefundAccounting: () => ({ data: accounting ? { getSaleRefundAccounting: accounting } : undefined, refetch: accountingRefetch }),
  useGetSalePaymentEvidence: (reference: string, enabled: boolean) => { evidenceHook(reference, enabled); return evidence },
  useCashContext: () => ({ data: actorId === null ? undefined : { cashManagementContext: { actorId, isSuperAdmin } } }),
  usePendingSaleRefunds: (limit: number, enabled: boolean) => { pendingHook(limit, enabled); return { pending: enabled ? pendingList : [], loading: false, error: undefined, refetch: jest.fn() } }
}))
// useFinancialLeaveGuard navega en cliente con el router de la app.
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('pkg-components', () => ({
  AwesomeModal: jest.requireActual('pkg-components/stories/molecules/Modal').AwesomeModal,
  Button: ({ children, primary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => <button {...props} data-primary={primary ? 'true' : undefined}>{children}</button>,
  // Formato numérico real y componentes reales de lista y alerta.
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  RefundProductList: jest.requireActual('pkg-components/stories/organisms/RefundProductList').RefundProductList,
  AlertInfo: jest.requireActual('pkg-components/stories/molecules/AlertInfo').AlertInfo,
  InputHooks: jest.requireActual('pkg-components/stories/molecules/Inputs/InputHooks/InputHooks').InputHooks,
  Checkbox: jest.requireActual('pkg-components/stories/atoms/Checkbox/Circular').Checkbox,
  ...jest.requireActual('pkg-components/stories/molecules/Inputs/InputSelect.js/NewSelect'),
  SearchBar: jest.requireActual('pkg-components/stories/molecules/SearchBar').SearchBar,
  ProcessStepper: jest.requireActual('pkg-components/stories/molecules/ProcessStepper').ProcessStepper,
  AmountHighlight: jest.requireActual('pkg-components/stories/molecules/AmountHighlight').AmountHighlight,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Icon: () => null,
  Stepper: jest.requireActual('pkg-components/stories/molecules/Stepper').Stepper,
  FinancialLedger: ({ rows }: { rows: Array<{ key: string, label: string, value: string | null }> }) =>
    <dl>{rows.map(row => <div key={row.key} data-testid={`ledger-${row.key}`}>{row.label}: {row.value ?? 'No registrado'}</div>)}</dl>
}))

const line = (id: string, overrides: Partial<Line> = {}): Line =>
  ({ shoppingCartId: id, soldQuantity: 2, returnedQuantity: 0, pendingQuantity: 0, remainingQuantity: 2, ...overrides })
const option = (sessionId: string, overrides: Partial<CashOption> = {}): CashOption => ({
  sessionId, registerId: `${sessionId}-register`, registerName: `Caja ${sessionId}`, eligible: true, reason: null, cashMinor: '1000000',
  sufficient: true, expectedBalanceMinor: null, balanceAfterMinor: null, ...overrides
})
const marked = (code: string | null, key: string, operation = 'request', details?: unknown) => Object.assign(new Error(code ?? 'Network down'), {
  graphQLErrors: code ? [{ extensions: { code, details } }] : [],
  refundFailure: { ...errors.classifyRefundError(code), operation, idempotencyKey: key }
})
const rejectWith = (code: string | null, operation = 'request') =>
  async (input: { idempotencyKey: string }) => { throw marked(code, input.idempotencyKey, operation) }

const notify = jest.fn()
const renderPage = () => render(<Context.Provider value={{ sendNotification: notify } as never}><RefundsPage /></Context.Provider>)
const search = (reference = 'SALE-1') => {
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: reference } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement)
}
const add = (name = 'Pizza', times = 1) => {
  for (let i = 0; i < times; i++) {fireEvent.click(screen.getByRole('button', { name: `Aumentar Cantidad a devolver de ${name}` }))}
}
const quantityOf = (name = 'Pizza') => screen.getByRole('button', { name: `Cantidad a devolver de ${name}` }).textContent
// jsdom no implementa scrollIntoView (lo usa la lista del selector).
Element.prototype.scrollIntoView = jest.fn()
/** Elige un destino por producto en el selector (abre la lista y pulsa la opción). */
const pickDestino = async (product: string, label: string): Promise<void> => {
  fireEvent.focus(screen.getByRole('combobox', { name: new RegExp(`Destino de ${product}`) }))
  fireEvent.click(await screen.findByRole('option', { name: label }))
}
const pickCondition = async (label: string): Promise<void> => {
  const combobox = screen.getByRole('combobox', { name: 'Condición de los productos' })
  fireEvent.focus(combobox)
  fireEvent.click(await screen.findByRole('option', { name: label }))
}
const writeReason = (text = 'Llegó fría') => fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: text } })
const main = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
const click = async (name: string | RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
// Deja pasar la espera de la consulta de cajas dentro de act (efectos incluidos).
const settle = async () => { await act(async () => { await new Promise(resolve => { setTimeout(resolve, 400) }) }) }
const readyCash = async (options: CashOption[]) => {
  paymentKind = 'CASH'
  cashOptions.mockResolvedValue(options)
  renderPage(); search(); add(); writeReason()
  await settle()
}

describe('RefundsPage', () => {
  beforeEach(() => {
    busy = false; paymentKind = 'CARD'; refunds = []; accounting = null; pendingRefundId = null; actorId = null; isSuperAdmin = false; denied = new Set()
    delete mockVersions['SALE-1']
    evidence = {}; evidenceHook.mockReset(); pendingList = []; pendingHook.mockReset()
    previewRefundable = '2000000'; summary = { remainingRefundableMinor: '2000000', originalRefundableMinor: '2000000' }
    products = [product('line-1', 'Pizza', 2)]
    lines = { 'line-1': line('line-1') }
    window.history.replaceState(null, '', '/finance/refunds')
    for (const mock of [request, quoteCash, quoteSelection, cashOptions, findRefundByKey, confirmExternal, cancelRefund, refresh, notify]) {mock.mockReset()}
    quoteSelection.mockResolvedValue({ amountMinor: '1000000', taxes: [] })
    refresh.mockResolvedValue(undefined)
  })
  afterEach(() => jest.restoreAllMocks())

  describe('devoluciones pendientes de confirmar (R-01)', () => {
    const PENDING = { id: 'r-9', saleId: 's-9', saleReference: 'T-00030946', amountMinor: '2142000', reason: 'Cambio de talla', requestedBy: 'u-1', requestedAt: '2026-04-01T05:01:00.000Z', ageDays: 3 }

    it('sin venta seleccionada lista las pendientes con total, antigüedad y motivo', () => {
      pendingList = [PENDING, { ...PENDING, id: 'r-10', saleReference: 'T-2', amountMinor: '1000000', ageDays: 0 }]
      renderPage()
      const panel = screen.getByRole('region', { name: 'Devoluciones pendientes de confirmar' })
      expect(within(panel).getByText(/2 devoluciones por/)).toBeTruthy()
      expect(within(panel).getByRole('article', { name: /Devolución pendiente de T-00030946/ })).toBeTruthy()
      expect(within(panel).getByText('Hace 3 días')).toBeTruthy()
      expect(within(panel).getByText('Hoy')).toBeTruthy()
      expect(within(panel).getAllByText(/Motivo: Cambio de talla/)).toHaveLength(2)
    })

    it('«Abrir venta» carga esa venta para confirmar o cancelar desde su historial', () => {
      pendingList = [PENDING]
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: 'Abrir la venta T-00030946 para confirmar o cancelar la devolución' }))
      expect((screen.getByLabelText('Referencia de venta') as HTMLInputElement).value).toBe('T-00030946')
      expect(screen.queryByRole('region', { name: 'Devoluciones pendientes de confirmar' })).toBeNull()
    })

    it('sin permiso de lectura no consulta ni muestra el panel', () => {
      denied = new Set(['getPendingSaleRefunds'])
      pendingList = [PENDING]
      renderPage()
      expect(pendingHook).toHaveBeenCalledWith(50, false)
      expect(screen.queryByRole('region', { name: 'Devoluciones pendientes de confirmar' })).toBeNull()
    })

    it('sin pendientes lo dice', () => {
      renderPage()
      expect(screen.getByText('No hay devoluciones esperando confirmación.')).toBeTruthy()
    })
  })

  describe('productos', () => {
    it('producto agotado queda visible, sin selector y con el motivo', () => {
      products = [product('line-1', 'Pizza', 2), product('line-2', 'Jugo', 1)]
      lines = { 'line-1': line('line-1'), 'line-2': line('line-2', { soldQuantity: 1, remainingQuantity: 0, returnedQuantity: 1, blockedReason: 'NO_REMAINING' }) }
      renderPage(); search()
      expect(screen.getByText('Jugo')).toBeTruthy()
      expect(screen.getByText('Ya se devolvió o está en proceso toda la cantidad vendida.')).toBeTruthy()
      expect(screen.queryByLabelText('Cantidad a devolver de Jugo')).toBeNull()
      expect(screen.getByLabelText('Cantidad a devolver de Pizza')).toBeTruthy()
    })

    it('FULL_REMAINING: cantidades de solo lectura y se envía todo lo disponible sin líneas', async () => {
      request.mockResolvedValue({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '2000000', cashSessionId: null })
      renderPage(); search()
      fireEvent.click(screen.getByRole('tab', { name: 'Todo lo restante' }))
      expect(screen.queryByLabelText('Cantidad a devolver de Pizza')).toBeNull()
      expect(screen.getByText('Todo lo disponible')).toBeTruthy()
      writeReason()
      await click('Solicitar devolución externa')
      expect(request).toHaveBeenCalledTimes(1)
      expect(request).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'SALE-1', scope: 'FULL_REMAINING', items: null, defaultDisposition: 'RESTOCK', reason: 'Llegó fría', cashSessionId: null, idempotencyKey: expect.any(String) }))
      expect(request.mock.calls[0][0].idempotencyKey).not.toBe('')
    })

    it('el botón deshabilitado explica qué falta', () => {
      paymentKind = 'CASH'
      cashOptions.mockResolvedValue([])
      renderPage(); search()
      const button = main(/Revisar devolución de efectivo/)
      expect(button.disabled).toBe(true)
      const hint = document.getElementById(button.getAttribute('aria-describedby') ?? '')
      expect(hint?.textContent).toContain('Selecciona al menos un producto')
      expect(hint?.textContent).toContain('Escribe el motivo')
      expect(hint?.textContent).toContain('Elige una caja')
    })

    it('tras éxito muestra el resultado y limpia el formulario: otro clic no repite la devolución', async () => {
      request.mockResolvedValue({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      expect(request).toHaveBeenCalledTimes(1)
      expect(request.mock.calls[0][0]).toMatchObject({ scope: 'SELECTED', items: [{ shoppingCartId: 'line-1', quantity: 1, disposition: 'RESTOCK' }], reason: 'Llegó fría', cashSessionId: null, expectedCashMinor: null })
      expect(screen.getByRole('heading', { name: 'Devolución pendiente de proveedor' })).toBeTruthy()
      expect(quantityOf()).toBe('0')
      expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).value).toBe('')
      expect(main(/Solicitar devolución externa/).disabled).toBe(true)
    })

    it('con un formulario a medias abre un modal antes de buscar otra venta', () => {
      const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
      renderPage(); search(); writeReason()
      search('SALE-2')
      expect(screen.getByText('Tienes cambios sin guardar')).toBeTruthy()
      expect(confirm).not.toHaveBeenCalled()
      fireEvent.click(screen.getByText('Seguir aquí'))
      expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).value).toBe('Llegó fría')
    })

    it('mientras procesa bloquea salir de la página', () => {
      busy = true
      renderPage()
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    })

    it('enlace profundo ?sale= busca la venta', () => {
      window.history.replaceState(null, '', '/finance/refunds?sale=T-77')
      renderPage()
      expect((screen.getByLabelText('Referencia de venta') as HTMLInputElement).value).toBe('T-77')
      expect(screen.getByLabelText('Cantidad a devolver de Pizza')).toBeTruthy()
    })
  })

  describe('resumen', () => {
    it('venta mixta: al solicitarla no se entrega dinero y se dice qué vuelve por cada medio', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '300000', electronicMinor: '700000', roundingMinor: '0', representable: true })
      request.mockResolvedValue({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: 's-1' })
      await readyCash([option('s-1', { cashMinor: '300000', balanceAfterMinor: '4700000', expectedBalanceMinor: '5000000' })])
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByText(/Esta venta se pagó con dos medios/).textContent).toMatch(/3\.000[\s\S]*7\.000[\s\S]*no sale dinero/)
      expect(screen.queryByText(/Entrega exactamente/)).toBeNull()
      await click('Solicitar devolución')
      expect(request).toHaveBeenCalledWith(expect.objectContaining({ cashSessionId: 's-1', expectedCashMinor: '300000' }))
    })

    it('muestra los importes del servidor sin recalcularlos', async () => {
      accounting = { confirmedRefundMinor: '500000', pendingRefundMinor: '0', verified: true, kardexVerified: true, stockIssues: [] }
      quoteCash.mockResolvedValue({ amountMinor: '1002000', cashMinor: '1000000', roundingMinor: '-2000', representable: true })
      await readyCash([option('s-1', { cashMinor: '1000000', balanceAfterMinor: '4000000', expectedBalanceMinor: '5000000' })])
      expect(screen.getByTestId('ledger-original').textContent).toContain('30000.00')
      expect(screen.getByTestId('ledger-confirmed').textContent).toContain('5000.00')
      expect(screen.getByTestId('ledger-refundable').textContent).toContain('20000.00')
      // El servidor cotiza al elegir productos y caja: el importe se ve antes de revisar, sin armar la entrega.
      await settle()
      expect(quoteCash).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'SALE-1', cashSessionId: 's-1' }))
      expect(screen.getByTestId('ledger-selected').textContent).toContain('10020.00')
      expect(screen.getByRole('group', { name: 'El cliente recibirá' }).textContent).toMatch(/10\.000,00/)
      expect(main(/Revisar devolución de efectivo/).disabled).toBe(false)
      expect(screen.getByTestId('ledger-after').textContent).toContain('40000.00')
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByTestId('ledger-selected').textContent).toContain('10020.00')
      expect(screen.getByTestId('ledger-cash').textContent).toContain('10000.00')
      expect(screen.getByTestId('ledger-register').textContent).toContain('Caja s-1')
    })
  })

  describe('venta parcialmente devuelta', () => {
    beforeEach(() => {
      previewRefundable = '200000'
      summary = { remainingRefundableMinor: '100000', originalRefundableMinor: '200000' }
      lines = { 'line-1': line('line-1', { returnedQuantity: 1, remainingQuantity: 1, refundableMinor: '100000' }) }
    })

    it('el máximo actual es lo restante; la base original solo como histórico', () => {
      renderPage(); search()
      expect(screen.getByTestId('ledger-refundable').textContent).toContain('1000.00')
      expect(screen.getByTestId('ledger-refundable').textContent).not.toContain('2000.00')
      expect(screen.getByTestId('ledger-base').textContent).toContain('Base original reembolsable: 2000.00')
      // Importe por línea: el restante de la línea.
      expect(screen.getByText(/1\.000,00/)).toBeTruthy()
    })

    it('sin resumen del servidor muestra «No disponible», nunca la base original', () => {
      summary = null
      renderPage(); search()
      expect(screen.getByTestId('ledger-refundable').textContent).toContain('No disponible')
      expect(screen.queryByTestId('ledger-base')).toBeNull()
    })

    it('una cotización por encima de lo restante no habilita confirmar', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '150000', cashMinor: '150000', roundingMinor: '0', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      const button = main(/Confirmar entrega de efectivo/)
      expect(button.disabled).toBe(true)
      expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toContain('La selección supera lo que queda por reembolsar')
    })

    it('una cotización dentro de lo restante sí habilita confirmar', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '100000', cashMinor: '100000', roundingMinor: '0', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(main(/Confirmar entrega de efectivo/).disabled).toBe(false)
    })
  })

  describe('rediseño', () => {
    const blockedRestock = (overrides: Partial<Line> = {}) => line('line-1', {
      restockBlockedReason: 'STOCK_MISSING', disabledDispositions: ['RESTOCK'], dispositionHint: 'Este producto no está en el inventario de este comercio.', ...overrides
    })
    const stepStatus = (label: string) => within(screen.getByRole('list', { name: 'Pasos de la devolución' })).getByText(label).closest('li')?.getAttribute('data-status')
    const roundingQuote = { amountMinor: '14987674', cashMinor: '14990000', roundingMinor: '2326', representable: true }
    const realEvidence = [
      { id: 'p-1', paymentKind: 'CASH', status: 'CONFIRMED', direction: 'COLLECTION', amountAppliedMinor: '18730674', settlementAmountMinor: '18730000', roundingDeltaMinor: '-674' },
      { id: 'p-2', paymentKind: 'CASH', status: 'CONFIRMED', direction: 'REFUND', amountAppliedMinor: '3743000', settlementAmountMinor: '3740000', roundingDeltaMinor: '-3000' },
      // No cuentan: pago con tarjeta y efectivo sin confirmar.
      { id: 'p-3', paymentKind: 'CARD', status: 'CONFIRMED', direction: 'COLLECTION', amountAppliedMinor: '100', settlementAmountMinor: '100', roundingDeltaMinor: '0' },
      { id: 'p-4', paymentKind: 'CASH', status: 'PENDING', direction: 'REFUND', amountAppliedMinor: '200', settlementAmountMinor: '200', roundingDeltaMinor: '0' }
    ]

    it('cabecera con un solo h1, chip de la venta y «Cambiar venta»', () => {
      renderPage(); search()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      const chip = screen.getByLabelText('Venta seleccionada')
      expect(chip.textContent).toContain('SALE-1')
      expect(chip.textContent).toContain('Tarjeta')
      expect(chip.textContent).toContain('Vendida')
      expect(screen.getByRole('button', { name: 'Cambiar venta' })).toBeTruthy()
    })

    it('buscador: un solo landmark search, input nombrado por su label y «Buscar venta» envía el form externo', () => {
      renderPage()
      const landmarks = screen.getAllByRole('search')
      expect(landmarks).toHaveLength(1)
      expect(landmarks[0].getAttribute('aria-label')).toBe('Buscar venta')
      const input = screen.getByLabelText('Referencia de venta') as HTMLInputElement
      expect(input.hasAttribute('aria-label')).toBe(false)
      const button = screen.getByRole('button', { name: 'Buscar venta' }) as HTMLButtonElement
      expect(button.getAttribute('form')).toBe('saleRefundForm')
      const form = document.getElementById('saleRefundForm') as HTMLFormElement
      expect(form.tagName).toBe('FORM')
      expect(form.contains(input)).toBe(true)
      expect(button.form).toBe(form)
    })

    it('stepper: Productos actual al inicio; Caja bloqueada con motivo si ninguna caja sirve', async () => {
      await readyCash([option('s-2', { eligible: false, reason: 'NOT_OWNER' })])
      expect(stepStatus('Productos')).toBe('done')
      expect(stepStatus('Motivo')).toBe('done')
      expect(stepStatus('Caja')).toBe('blocked')
      expect(screen.getByText('No hay cajas que puedan entregar el efectivo')).toBeTruthy()
      expect(stepStatus('Revisar y confirmar')).toBe('current')
    })

    it('stepper sin efectivo: el paso es «Método» y ya está hecho', () => {
      renderPage(); search()
      expect(stepStatus('Productos')).toBe('current')
      expect(stepStatus('Método')).toBe('done')
      expect(stepStatus('Motivo')).toBe('pending')
    })

    it('héroe: «—» con indicación sin cotización y el efectivo del servidor tras revisar', async () => {
      quoteCash.mockResolvedValue(roundingQuote)
      await readyCash([option('s-1')])
      const hero = screen.getByRole('group', { name: 'El cliente recibirá' })
      expect(hero.textContent).toContain('Sin importe')
      expect(hero.textContent).toContain('Selecciona productos y revisa la devolución')
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByRole('group', { name: 'El cliente recibirá' }).textContent).toMatch(/149\.900,00/)
    })

    it('redondeo +23,26: fila del servidor y «¿Por qué?» con la evidencia real de pagos', async () => {
      evidence = { data: { getSalePaymentEvidence: realEvidence } }
      quoteCash.mockResolvedValue(roundingQuote)
      await readyCash([option('s-1')])
      expect(evidenceHook).toHaveBeenLastCalledWith('SALE-1', true)
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByTestId('ledger-rounding').textContent).toBe('Ajuste de redondeo de efectivo: 23.26')
      expect(screen.getByTestId('ledger-cash').textContent).toContain('149900.00')
      await click('¿Por qué hay un ajuste de redondeo?')
      const items = screen.getAllByRole('listitem').map(item => item.textContent ?? '')
      expect(items.find(item => item.startsWith('Cobro original en efectivo'))).toMatch(/recibido .*187\.300,00 de .*187\.306,74 \(-.*6,74\)/)
      expect(items.find(item => item.startsWith('Devolución previa'))).toMatch(/entregado .*37\.400,00 de .*37\.430,00 \(-.*30,00\)/)
      expect(items.find(item => item.startsWith('Al completar'))).toMatch(/187\.300,00/)
      expect(items.filter(item => /^(Cobro|Devolución previa)/.test(item))).toHaveLength(2)
      expect(screen.getByText(/un poco más que el importe reembolsable/)).toBeTruthy()
    })

    it('redondeo sin evidencia (sin permiso o error): solo explicación genérica sin cifras', async () => {
      evidence = { error: new Error('Forbidden'), data: { getSalePaymentEvidence: realEvidence } }
      quoteCash.mockResolvedValue(roundingQuote)
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      await click('¿Por qué hay un ajuste de redondeo?')
      expect(screen.getByText(/La caja entrega efectivo en múltiplos de su unidad/)).toBeTruthy()
      expect(screen.queryByText(/Cobro original en efectivo/)).toBeNull()
    })

    it('el ajuste es el que cotiza el servidor, no se calcula en el front', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '1000000', roundingMinor: '500', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByTestId('ledger-rounding').textContent).toBe('Ajuste de redondeo de efectivo: 5.00')
    })

    it('sin ajuste (redondeo cero) no muestra la fila ni el «¿Por qué?»', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '1000000', roundingMinor: '0', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(screen.queryByTestId('ledger-rounding')).toBeNull()
      expect(screen.queryByRole('button', { name: '¿Por qué hay un ajuste de redondeo?' })).toBeNull()
    })

    it('REFUND_STOCK_MISSING en FULL_REMAINING: la línea queda marcada y el destino común en conflicto', async () => {
      request.mockImplementationOnce(async (input: { idempotencyKey: string }) => {
        throw marked('REFUND_STOCK_UNMANAGED', input.idempotencyKey, 'request', { lines: [{ shoppingCartId: 'line-1', productName: 'Pizza', catalogProductId: 'p-1', reason: 'UNMANAGED' }] })
      })
      renderPage(); search(); writeReason()
      fireEvent.click(screen.getByRole('tab', { name: 'Todo lo restante' }))
      await click('Solicitar devolución externa')
      expect(screen.getByText('1 producto no se puede reintegrar al inventario')).toBeTruthy()
      expect(main(/Solicitar devolución externa/).disabled).toBe(true)
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    })

    it('ajuste negativo: se explica que esta vez se entrega menos', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1002000', cashMinor: '1000000', roundingMinor: '-2000', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      await click('¿Por qué hay un ajuste de redondeo?')
      expect(screen.getByText(/un poco menos que el importe reembolsable/)).toBeTruthy()
    })

    it('sin efectivo no consulta la evidencia de pagos', () => {
      renderPage(); search()
      expect(evidenceHook).toHaveBeenLastCalledWith('SALE-1', false)
    })

    it('RESTOCK bloqueado: el destino por defecto es «Sin stock gestionado» y se envía así', async () => {
      lines = { 'line-1': blockedRestock() }
      request.mockResolvedValue({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      renderPage(); search(); add(); writeReason()
      const select = screen.getByRole('combobox', { name: /Destino de Pizza/ }) as HTMLInputElement
      expect(select.value).toBe('Sin stock gestionado')
      fireEvent.focus(select)
      expect((await screen.findByRole('option', { name: 'A inventario' })).getAttribute('aria-disabled')).toBe('true')
      await click('Solicitar devolución externa')
      expect(request.mock.calls[0][0].items).toEqual([{ shoppingCartId: 'line-1', quantity: 1, disposition: 'NO_STOCK' }])
    })

    it('RESTOCK bloqueado: la opción deshabilitada no se puede elegir y el destino sin reintegro se conserva', async () => {
      lines = { 'line-1': blockedRestock() }
      request.mockResolvedValue({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      renderPage(); search(); add(); writeReason()
      await pickDestino('Pizza', 'A inventario')
      fireEvent.blur(screen.getByRole('combobox', { name: /Destino de Pizza/ }))
      expect((screen.getByRole('combobox', { name: /Destino de Pizza/ }) as HTMLInputElement).value).toBe('Sin stock gestionado')
      expect(main(/Solicitar devolución externa/).disabled).toBe(false)
      await click('Solicitar devolución externa')
      expect(request.mock.calls[0][0].items).toEqual([{ shoppingCartId: 'line-1', quantity: 1, disposition: 'NO_STOCK' }])
    })

    it('FULL_REMAINING con líneas sin reintegro: alerta persistente, bloquea y ofrece elegir destino por producto', async () => {
      lines = { 'line-1': blockedRestock() }
      renderPage(); search(); writeReason()
      fireEvent.click(screen.getByRole('tab', { name: 'Todo lo restante' }))
      expect(screen.getByRole('alert').textContent).toContain('1 producto no se puede reintegrar al inventario')
      expect(main(/Solicitar devolución externa/).disabled).toBe(true)
      await pickCondition('Sin inventario gestionado')
      expect(main(/Solicitar devolución externa/).disabled).toBe(false)
      await pickCondition('Reintegrar al inventario')
      fireEvent.click(screen.getByRole('button', { name: 'Elegir destino por producto' }))
      expect(screen.getByLabelText('Cantidad a devolver de Pizza')).toBeTruthy()
      expect(screen.queryAllByRole('alert')).toHaveLength(0)
    })

    it('REFUND_STOCK_MISSING: marca exactamente las líneas rechazadas y exige otro destino', async () => {
      products = [product('line-1', 'Pizza', 2), product('line-2', 'Jugo', 2)]
      lines = { 'line-1': line('line-1'), 'line-2': line('line-2') }
      request.mockImplementationOnce(async (input: { idempotencyKey: string }) => {
        throw marked('REFUND_STOCK_MISSING', input.idempotencyKey, 'request', { lines: [{ shoppingCartId: 'line-1', productName: 'Pizza', catalogProductId: 'p-1', reason: 'MISSING' }] })
      })
      renderPage(); search(); add('Pizza'); add('Jugo'); writeReason()
      await click('Solicitar devolución externa')
      expect(screen.getByText(/No se registró la devolución: este producto no está en el inventario/)).toBeTruthy()
      expect(screen.getByRole('combobox', { name: /Destino de Pizza/ }).getAttribute('aria-invalid')).toBe('true')
      expect(screen.getByRole('combobox', { name: /Destino de Jugo/ }).getAttribute('aria-invalid')).toBe('false')
      expect(main(/Solicitar devolución externa/).disabled).toBe(true)
      expect(screen.queryByRole('button', { name: /Reintentar/ })).toBeNull()
      await pickDestino('Pizza', 'Dañado')
      expect(main(/Solicitar devolución externa/).disabled).toBe(false)
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('barra de acción (móvil) con el importe héroe y el botón principal', async () => {
      quoteCash.mockResolvedValue(roundingQuote)
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      const bar = screen.getByRole('region', { name: 'Acción principal' })
      expect(bar.textContent).toMatch(/El cliente recibirá.*149\.900,00/)
      expect(within(bar).getByRole('button', { name: /Confirmar entrega de efectivo/ })).toBeTruthy()
    })

    it('el detalle del resumen se abre y cierra con aria-expanded', () => {
      renderPage(); search()
      const toggle = screen.getByRole('button', { name: 'Ver detalle del resumen' })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(toggle.getAttribute('aria-controls')).toBe('refund-summary-details')
      fireEvent.click(toggle)
      expect(screen.getByRole('button', { name: 'Ocultar detalle' }).getAttribute('aria-expanded')).toBe('true')
    })

    it('varias alertas a la vez: solo una con role=alert', async () => {
      lines = { 'line-1': blockedRestock() }
      accounting = { confirmedRefundMinor: '0', pendingRefundMinor: '0', verified: false, kardexVerified: false, stockIssues: [] }
      await readyCash([option('s-2', { eligible: false, reason: 'NOT_OWNER' })])
      fireEvent.click(screen.getByRole('tab', { name: 'Todo lo restante' }))
      await settle()
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    })
  })

  describe('caja', () => {
    it('una sola elegible se selecciona sola; la ajena se ve con su motivo y no se puede elegir', async () => {
      await readyCash([option('s-1'), option('s-2', { eligible: false, reason: 'NOT_OWNER', sufficient: null })])
      const own = screen.getByRole('checkbox', { name: /Caja s-1/ }) as HTMLInputElement
      const other = screen.getByRole('checkbox', { name: /Caja s-2/ }) as HTMLInputElement
      expect(own.checked).toBe(true)
      expect(other.disabled).toBe(true)
      expect(screen.getByText('Abierta por otro operador')).toBeTruthy()
      expect(screen.getByText('Saldo suficiente')).toBeTruthy()
      expect(cashOptions).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'SALE-1', scope: 'SELECTED', items: [{ shoppingCartId: 'line-1', quantity: 1, disposition: 'RESTOCK' }] }))
    })

    it('saldo insuficiente se explica en texto', async () => {
      await readyCash([option('s-1'), option('s-3', { eligible: false, reason: 'INSUFFICIENT', sufficient: false })])
      expect(screen.getByText('Saldo esperado insuficiente')).toBeTruthy()
    })

    it('varias elegibles: espera la elección del usuario', async () => {
      await readyCash([option('s-1'), option('s-2')])
      expect((screen.getByRole('checkbox', { name: /Caja s-1/ }) as HTMLInputElement).checked).toBe(false)
      expect(main(/Revisar devolución de efectivo/).disabled).toBe(true)
      fireEvent.click(screen.getByRole('checkbox', { name: /Caja s-2/ }))
      expect(main(/Revisar devolución de efectivo/).disabled).toBe(false)
    })

    it('ninguna elegible: alerta persistente que bloquea antes de revisar, con enlace a caja y reconsulta', async () => {
      await readyCash([option('s-2', { eligible: false, reason: 'NOT_OWNER' })])
      expect(screen.getByText('Ninguna caja puede entregar este efectivo')).toBeTruthy()
      expect(screen.getByText('Ir a gestión de caja').getAttribute('href')).toBe('/finance/cash')
      expect(main(/Revisar devolución de efectivo/).disabled).toBe(true)
      cashOptions.mockResolvedValue([option('s-1')])
      await click('Actualizar cajas')
      expect((screen.getByRole('checkbox', { name: /Caja s-1/ }) as HTMLInputElement).checked).toBe(true)
      expect(quoteCash).not.toHaveBeenCalled()
    })

    it('efectivo: revalida cajas, cotiza y envía el efectivo y la caja que vio el cajero', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1002000', cashMinor: '1000000', roundingMinor: '-2000', representable: true })
      request.mockResolvedValue({ id: 'r-1', status: 'COMPLETED', amountMinor: '1002000', cashSessionId: 's-1' })
      await readyCash([option('s-1')])
      const before = cashOptions.mock.calls.length
      await click(/Revisar devolución de efectivo/)
      expect(cashOptions.mock.calls.length).toBe(before + 1)
      expect(quoteCash).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'SALE-1', cashSessionId: 's-1' }))
      expect(request).not.toHaveBeenCalled()
      expect(screen.getByText(/Entrega exactamente/).textContent).toContain('redondeo del cobro original')
      await click(/Confirmar entrega de efectivo/)
      expect(request.mock.calls[0][0]).toMatchObject({ expectedCashMinor: '1000000', cashSessionId: 's-1' })
      expect(screen.getByRole('heading', { name: 'Devolución confirmada' })).toBeTruthy()
      expect(screen.getByText('Caja que entregó').nextSibling?.textContent).toBe('Caja s-1')
    })

    it('cambiar la selección invalida la revisión del efectivo', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '1000000', roundingMinor: '0', representable: true })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByRole('button', { name: /Confirmar entrega de efectivo/ })).toBeTruthy()
      add()
      expect(screen.queryByRole('button', { name: /Confirmar entrega de efectivo/ })).toBeNull()
    })

    it('antes de revisar revalida: si la caja dejó de ser elegible no cotiza y avisa de forma persistente', async () => {
      await readyCash([option('s-1')])
      cashOptions.mockResolvedValue([option('s-1', { eligible: false, reason: 'NOT_OPEN' })])
      await click(/Revisar devolución de efectivo/)
      await settle()
      expect(quoteCash).not.toHaveBeenCalled()
      expect(screen.getByText('La caja elegida dejó de estar disponible')).toBeTruthy()
      expect(screen.getByText('No está abierta', { selector: '.cashReason' })).toBeTruthy()
    })

    it('importe no entregable: no arma la entrega', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000050', cashMinor: '1000050', roundingMinor: '0', representable: false })
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(screen.getByText('Importe no entregable')).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Confirmar entrega de efectivo/ })).toBeNull()
    })

    it('sin cotización no se arma la entrega', async () => {
      quoteCash.mockRejectedValue(new Error('caída'))
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      expect(screen.queryByRole('button', { name: /Confirmar entrega de efectivo/ })).toBeNull()
      expect(screen.getByText('No se pudo calcular el efectivo')).toBeTruthy()
    })
  })

  describe('errores', () => {
    it('REFUND_CASH_OPERATOR: alerta con acciones, revalida cajas y elige la que sigue siendo válida; una sola role=alert', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '1000000', roundingMinor: '0', representable: true })
      request.mockImplementation(rejectWith('REFUND_CASH_OPERATOR'))
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      cashOptions.mockResolvedValue([option('s-1', { eligible: false, reason: 'NOT_OWNER' }), option('s-2')])
      await click(/Confirmar entrega de efectivo/)
      await settle()
      expect(screen.getByText('Esta caja pertenece a otro operador')).toBeTruthy()
      expect(screen.getByText(/Selecciona una caja abierta a tu nombre para continuar/)).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Cambiar caja' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Consultar cajas disponibles' })).toBeTruthy()
      expect(screen.getAllByText('Ir a gestión de caja')[0].getAttribute('href')).toBe('/finance/cash')
      expect((screen.getByRole('checkbox', { name: /Caja s-2/ }) as HTMLInputElement).checked).toBe(true)
      expect(screen.getByText('La caja elegida dejó de estar disponible')).toBeTruthy()
      expect(screen.getAllByRole('alert')).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Verificar estado' })).toBeNull()
      // Rechazo definitivo: el siguiente intento usa una llave nueva.
      request.mockResolvedValue({ id: 'r-1', status: 'COMPLETED', amountMinor: '1000000', cashSessionId: 's-2' })
      await click(/Revisar devolución de efectivo/)
      await click(/Confirmar entrega de efectivo/)
      expect(request.mock.calls[1][0].cashSessionId).toBe('s-2')
      expect(request.mock.calls[1][0].idempotencyKey).not.toBe(request.mock.calls[0][0].idempotencyKey)
    })

    it('incierto: bloquea una llave nueva y al verificar encuentra la devolución', async () => {
      request.mockImplementation(rejectWith(null))
      findRefundByKey.mockResolvedValue({ id: 'r-9', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      expect(screen.getByText('No sabemos si la devolución se registró')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Descartar intento' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Reintentar con la misma solicitud' })).toBeNull()
      add()
      const button = main(/Solicitar devolución externa/)
      expect(button.disabled).toBe(true)
      expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Verifica el estado del intento anterior')
      await click('Verificar estado')
      expect(findRefundByKey).toHaveBeenCalledWith(request.mock.calls[0][0].idempotencyKey, 'SALE-1')
      expect(screen.getByRole('heading', { name: 'Devolución pendiente de proveedor' })).toBeTruthy()
      expect(screen.queryByText('No sabemos si la devolución se registró')).toBeNull()
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('incierto: si no existe ofrece reintentar con la MISMA llave y solo entonces descartar', async () => {
      request.mockImplementationOnce(rejectWith('REFUND_RETRYABLE')).mockResolvedValueOnce({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      findRefundByKey.mockResolvedValue(null)
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      writeReason('Otro motivo')
      await click('Verificar estado')
      expect(screen.getByRole('button', { name: 'Descartar intento' })).toBeTruthy()
      await click('Reintentar con la misma solicitud')
      expect(request).toHaveBeenCalledTimes(2)
      expect(request.mock.calls[1][0]).toEqual(request.mock.calls[0][0])
    })

    it('incierto: descartar después de verificar libera el formulario', async () => {
      request.mockImplementation(rejectWith(null))
      findRefundByKey.mockResolvedValue(null)
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      await click('Verificar estado')
      await click('Descartar intento')
      expect(main(/Solicitar devolución externa/).disabled).toBe(false)
    })

    it('incierto: si el servidor rechaza la verificación dice por qué y no deja descartar', async () => {
      request.mockImplementation(rejectWith(null))
      findRefundByKey.mockRejectedValue(Object.assign(new Error('Tu rol no puede consultar devoluciones.'), { graphQLErrors: [{ extensions: { code: 'FORBIDDEN' } }] }))
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      await click('Verificar estado')
      expect(screen.getByText(/Tu rol no puede consultar devoluciones/)).toBeTruthy()
      expect(screen.queryByText('Descartar intento')).toBeNull()
    })

    it('incierto: buscar de nuevo la misma venta conserva el intento y su llave', async () => {
      request.mockImplementationOnce(rejectWith(null)).mockResolvedValueOnce({ id: 'r-1', status: 'PENDING_EXTERNAL', amountMinor: '1000000', cashSessionId: null })
      findRefundByKey.mockResolvedValue(null)
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      await act(async () => { search('SALE-1') })
      expect(refresh).toHaveBeenCalled()
      expect(screen.getByText('No sabemos si la devolución se registró')).toBeTruthy()
      await click('Verificar estado')
      await click('Reintentar con la misma solicitud')
      expect(request).toHaveBeenCalledTimes(2)
      expect(request.mock.calls[1][0].idempotencyKey).toBe(request.mock.calls[0][0].idempotencyKey)
    })

    it('incierto: cambiar de venta exige confirmar que puede duplicar; si no se acepta, conserva el intento', async () => {
      const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
      request.mockImplementation(rejectWith(null))
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      await act(async () => { search('SALE-2') })
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining('duplicado'))
      expect(screen.getByText('No sabemos si la devolución se registró')).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Verificar estado' })).toBeTruthy()
      confirm.mockReturnValue(true)
      await act(async () => { search('SALE-2') })
      expect(screen.queryByText('No sabemos si la devolución se registró')).toBeNull()
    })

    it('incierto: el formulario queda bloqueado y se resume el efectivo y la caja del intento', async () => {
      quoteCash.mockResolvedValue({ amountMinor: '1000000', cashMinor: '1000000', roundingMinor: '0', representable: true })
      request.mockImplementation(rejectWith(null))
      await readyCash([option('s-1')])
      await click(/Revisar devolución de efectivo/)
      await click(/Confirmar entrega de efectivo/)
      expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).disabled).toBe(true)
      expect(main(/Aumentar Cantidad a devolver de Pizza/).disabled).toBe(true)
      expect((screen.getByRole('tab', { name: 'Todo lo restante' }) as HTMLButtonElement).disabled).toBe(true)
      expect(screen.getByText(/Intento pendiente/).textContent).toMatch(/entrega de .*10\.000,00 en efectivo desde Caja s-1/)
    })

    it('incierto: un error o éxito del historial no borra la alerta del intento por verificar', async () => {
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null }]
      request.mockImplementation(rejectWith(null))
      cancelRefund.mockImplementationOnce(rejectWith('REFUND_INVALID_STATE', 'cancel')).mockResolvedValueOnce({ status: 'CANCELLED' })
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), { target: { value: 'Cliente desistió' } })
      await click('Confirmar cancelación pendiente')
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'La devolución cambió de estado', backgroundColor: 'error' }))
      expect(screen.getByRole('button', { name: 'Verificar estado' })).toBeTruthy()
      await click('Confirmar cancelación pendiente')
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Solicitud cancelada' }))
      expect(screen.getByRole('button', { name: 'Verificar estado' })).toBeTruthy()
    })

    it('REFRESH: refresca la venta y recorta las cantidades al nuevo máximo', async () => {
      request.mockImplementation(rejectWith('REFUND_QUANTITY_EXCEEDED'))
      refresh.mockImplementation(async () => { lines = { 'line-1': line('line-1', { remainingQuantity: 1, pendingQuantity: 1 }) } })
      renderPage(); search(); add('Pizza', 2); writeReason()
      expect(quantityOf()).toBe('2')
      await click('Solicitar devolución externa')
      expect(refresh).toHaveBeenCalled()
      expect(quantityOf()).toBe('1')
      expect(screen.getByText('La venta cambió')).toBeTruthy()
      expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).value).toBe('Llegó fría')
    })

    it('FIX_INPUT: el mensaje aparece junto a los productos', async () => {
      request.mockImplementation(rejectWith('REFUND_STOCK_MISSING'))
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      const products = screen.getByRole('heading', { name: 'Productos de la venta' }).closest('section') as HTMLElement
      expect(within(products).getByText(/no se pueden reintegrar al inventario/)).toBeTruthy()
    })

    it('DEFINITIVE: mensaje traducido sin pedir verificación', async () => {
      request.mockImplementation(rejectWith('REFUND_WRONG_METHOD'))
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      expect(screen.getByRole('alert').textContent).toContain('Método de pago distinto')
      expect(screen.queryByRole('button', { name: 'Verificar estado' })).toBeNull()
    })

    it('AUTHORIZATION: alerta persistente sin reintento', async () => {
      request.mockImplementation(rejectWith('REFUND_FORBIDDEN'))
      renderPage(); search(); add(); writeReason()
      await click('Solicitar devolución externa')
      expect(screen.getByRole('alert').textContent).toContain('Sin permiso')
      expect(screen.queryByRole('button', { name: /Reintentar/ })).toBeNull()
    })
  })

  describe('historial', () => {
    beforeEach(() => { refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null }] })

    it('al reintentar una confirmación incierta conserva la misma llave', async () => {
      confirmExternal.mockImplementationOnce(rejectWith(null, 'confirmExternal')).mockResolvedValueOnce({ status: 'COMPLETED' })
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      expect(screen.getByText(/supervisor distinto/)).toBeTruthy()
      fireEvent.change(screen.getByLabelText('Número de la anulación o transferencia (opcional)'), { target: { value: 'provider-123' } })
      await click('Confirmo que el cliente recibió el dinero')
      expect(screen.getByText('No sabemos si la confirmación se registró')).toBeTruthy()
      await click('Confirmo que el cliente recibió el dinero')
      expect(confirmExternal).toHaveBeenCalledTimes(2)
      expect(confirmExternal.mock.calls[1][0].idempotencyKey).toBe(confirmExternal.mock.calls[0][0].idempotencyKey)
    })

    it('regla de dos personas: el rechazo se muestra junto al botón de confirmar', async () => {
      confirmExternal.mockImplementationOnce(rejectWith('REFUND_SECOND_APPROVER_REQUIRED', 'confirmExternal'))
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      await click('Confirmo que el cliente recibió el dinero')
      expect(screen.getByRole('alert').textContent).toContain('Se requiere otro supervisor')
    })

    it('superadmin (dueño): confirma la devolución que él mismo solicitó', () => {
      pendingRefundId = 'refund-1'; actorId = 'u-1'; isSuperAdmin = true
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null, requestedBy: 'u-1' }]
      renderPage(); search()
      expect(screen.getByRole('button', { name: 'Confirmar abono' })).toBeTruthy()
      expect(screen.queryByText(/Tú solicitaste esta devolución/)).toBeNull()
    })

    it('quien solicitó la devolución no ve «Confirmar abono»: se le explica por qué', () => {
      pendingRefundId = 'refund-1'; actorId = 'u-1'
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null, requestedBy: 'u-1' }]
      renderPage(); search()
      expect(screen.queryByRole('button', { name: 'Confirmar abono' })).toBeNull()
      expect(screen.getByText(/Tú solicitaste esta devolución/)).toBeTruthy()
    })

    it('un paso a la vez: al abrir la confirmación se ocultan las acciones y «Volver» las devuelve', () => {
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      expect(screen.queryByRole('button', { name: 'Confirmar abono' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull()
      expect(document.activeElement).toBe(screen.getByLabelText('Número de la anulación o transferencia (opcional)'))
      fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
      expect(screen.getByRole('button', { name: 'Confirmar abono' })).toBeTruthy()
    })

    it('sin referencia externa (opcional) confirma y envía null', async () => {
      confirmExternal.mockResolvedValueOnce({ status: 'COMPLETED' })
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      await click('Confirmo que el cliente recibió el dinero')
      expect(confirmExternal).toHaveBeenCalledTimes(1)
      expect(confirmExternal.mock.calls[0][0]).toMatchObject({ refundId: 'refund-1', externalReference: null, externallyVerified: true })
    })

    it('la cancelación exige el motivo del operador y reintenta con la misma llave', async () => {
      cancelRefund.mockImplementationOnce(rejectWith(null, 'cancel')).mockResolvedValueOnce({ status: 'CANCELLED' })
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(main(/Confirmar cancelación pendiente/).disabled).toBe(true)
      fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), { target: { value: 'Cliente desistió' } })
      await click('Confirmar cancelación pendiente')
      await click('Confirmar cancelación pendiente')
      expect(cancelRefund).toHaveBeenCalledTimes(2)
      expect(cancelRefund.mock.calls[0][0]).toMatchObject({ refundId: 'refund-1', reason: 'Cliente desistió' })
      expect(cancelRefund.mock.calls[1][0].idempotencyKey).toBe(cancelRefund.mock.calls[0][0].idempotencyKey)
    })

    it('un rechazo definitivo de la cancelación libera la llave', async () => {
      cancelRefund.mockImplementation(rejectWith('REFUND_INVALID_STATE', 'cancel'))
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), { target: { value: 'Cliente desistió' } })
      await click('Confirmar cancelación pendiente')
      await click('Confirmar cancelación pendiente')
      expect(cancelRefund.mock.calls[1][0].idempotencyKey).not.toBe(cancelRefund.mock.calls[0][0].idempotencyKey)
    })

    it('reintento tras confirmación incierta reenvía el comprobante del intento, no el editado', async () => {
      confirmExternal.mockImplementationOnce(rejectWith(null, 'confirmExternal')).mockResolvedValueOnce({ status: 'COMPLETED' })
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      fireEvent.change(screen.getByLabelText('Número de la anulación o transferencia (opcional)'), { target: { value: 'provider-123' } })
      await click('Confirmo que el cliente recibió el dinero')
      fireEvent.change(screen.getByLabelText('Número de la anulación o transferencia (opcional)'), { target: { value: 'provider-999' } })
      expect((screen.getByLabelText('Número de la anulación o transferencia (opcional)') as HTMLInputElement).value).toBe('provider-123')
      await click('Confirmo que el cliente recibió el dinero')
      expect(confirmExternal.mock.calls[1][0]).toEqual(confirmExternal.mock.calls[0][0])
      expect(confirmExternal.mock.calls[1][0].externalReference).toBe('provider-123')
    })

    it('comprobante externo duplicado: error en el campo y la corrección usa otra llave', async () => {
      const duplicate = async (input: { idempotencyKey: string }) => {
        throw Object.assign(new Error('duplicado'), {
          graphQLErrors: [{ extensions: { code: 'REFUND_EXTERNAL_REFERENCE_DUPLICATE' } }],
          refundFailure: { code: 'REFUND_EXTERNAL_REFERENCE_DUPLICATE', kind: 'DEFINITIVE', recovery: 'NONE', verifyByKey: false, operation: 'confirmExternal', idempotencyKey: input.idempotencyKey }
        })
      }
      confirmExternal.mockImplementationOnce(duplicate).mockResolvedValueOnce({ status: 'COMPLETED' })
      renderPage(); search()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar abono' }))
      fireEvent.change(screen.getByLabelText('Número de la anulación o transferencia (opcional)'), { target: { value: 'provider-123' } })
      await click('Confirmo que el cliente recibió el dinero')
      const input = screen.getByLabelText('Número de la anulación o transferencia (opcional)')
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toContain('ya está registrado en otra devolución')
      fireEvent.change(input, { target: { value: 'provider-456' } })
      expect(input.getAttribute('aria-invalid')).toBe('false')
      await click('Confirmo que el cliente recibió el dinero')
      expect(confirmExternal.mock.calls[1][0].externalReference).toBe('provider-456')
      expect(confirmExternal.mock.calls[1][0].idempotencyKey).not.toBe(confirmExternal.mock.calls[0][0].idempotencyKey)
    })
  })

  it('venta corregida: no dice «devuelta», nombra la venta real y la busca en esta misma página', async () => {
    mockVersions['SALE-1'] = 'SALE-1-V2'
    summary = { remainingRefundableMinor: '0', originalRefundableMinor: '2000000' }
    refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'COMPLETED', reason: 'Corrección', cashSessionId: null,
      requestedBy: 'u-1', requestedByName: 'Ana', requestedAt: '2026-12-05T10:00', confirmedByName: 'Luis', confirmedAt: '2026-12-05T11:00' } as never]
    renderPage(); search()
    const bar = screen.getByRole('region', { name: 'Acción principal' })
    expect(within(bar).getByText('Corregida')).toBeTruthy()
    expect(bar.textContent).toContain('La venta real es SALE-1-V2: haz la devolución ahí.')
    expect(within(screen.getByLabelText('Venta seleccionada')).getByText('Corregida')).toBeTruthy()
    expect(screen.getAllByText('Revertido por la corrección').length).toBeGreaterThan(0)
    expect(screen.getByTestId('ledger-confirmed').textContent).toContain('Revertido por la corrección')
    expect(screen.queryByText(/Devuelta por completo|devuelta por completo|Devuelto al cliente|No queda nada por reembolsar|ya se devolvió/)).toBeNull()
    summary = { remainingRefundableMinor: '2000000', originalRefundableMinor: '2000000' }; refunds = []
    await click('Buscar SALE-1-V2')
    expect(screen.getByLabelText<HTMLInputElement>('Referencia de venta').value).toBe('SALE-1-V2')
    expect(within(screen.getByLabelText('Venta seleccionada')).getByText('SALE-1-V2')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Solicitar devolución externa/ })).toBeTruthy()
  })

  it('venta devuelta por completo: dice quién devolvió y cuándo', () => {
    summary = { remainingRefundableMinor: '0', originalRefundableMinor: '2000000' }
    refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'COMPLETED', reason: 'Cliente', cashSessionId: null,
      requestedBy: 'u-1', requestedByName: 'Ana', requestedAt: '2026-12-05T10:00', confirmedByName: 'Luis', confirmedAt: '2026-12-05T11:00' } as never]
    renderPage(); search()
    const bar = screen.getByRole('region', { name: 'Acción principal' })
    expect(bar.textContent).toContain('Solicitó Ana · fecha:2026-12-05T10:00. Devolvió Luis · fecha:2026-12-05T11:00')
  })

  it('venta devuelta por completo: el empleado enlaza a su ficha y el stepper queda bloqueado', () => {
    summary = { remainingRefundableMinor: '0', originalRefundableMinor: '2000000' }
    refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'COMPLETED', reason: 'Cliente', cashSessionId: null,
      requestedBy: 'u-1', requestedByName: 'Ana', requestedByEmployeeId: 'e-1', requestedAt: '2026-12-05T10:00',
      confirmedByName: 'Luis', confirmedByEmployeeId: null, confirmedAt: '2026-12-05T11:00' } as never]
    renderPage(); search()
    const bar = within(screen.getByRole('region', { name: 'Acción principal' }))
    expect(bar.getByRole('link', { name: 'Ana' }).getAttribute('href')).toBe('/management/employees/e-1')
    expect(bar.queryByRole('link', { name: 'Luis' })).toBeNull()
    const step = within(screen.getByRole('list', { name: 'Pasos de la devolución' })).getByText('Productos').closest('li')
    expect(step?.getAttribute('data-status')).toBe('blocked')
  })

  it('sin permiso para ver empleados: el nombre no es enlace', () => {
    denied = new Set(['employees'])
    summary = { remainingRefundableMinor: '0', originalRefundableMinor: '2000000' }
    refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'COMPLETED', reason: 'Cliente', cashSessionId: null,
      requestedBy: 'u-1', requestedByName: 'Ana', requestedByEmployeeId: 'e-1', requestedAt: '2026-12-05T10:00' } as never]
    renderPage(); search()
    expect(screen.queryByRole('link', { name: 'Ana' })).toBeNull()
  })

  it('rol de solo consulta: etiqueta «Solo consulta» en lugar del botón', () => {
    denied = new Set(['requestSaleRefund'])
    renderPage(); search()
    expect(within(screen.getByRole('region', { name: 'Acción principal' })).getByText('Solo consulta')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Solicitar devolución externa/ })).toBeNull()
  })

  it('venta devuelta por completo: no ofrece solicitar otra devolución ni pide motivo', () => {
    summary = { remainingRefundableMinor: '0', originalRefundableMinor: '2000000' }
    renderPage(); search()
    expect(within(screen.getByRole('region', { name: 'Acción principal' })).getByText('Devuelta por completo')).toBeTruthy()
    expect(screen.getByText('No queda nada por reembolsar en esta venta.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Solicitar devolución externa/ })).toBeNull()
    expect(screen.queryByLabelText('Motivo de la devolución')).toBeNull()
  })

  describe('devolución pendiente en la venta', () => {
    it('bloquea selección y envío con el motivo visible, en lo que falta y en el paso Productos', () => {
      pendingRefundId = 'refund-1'; actorId = 'u-2'
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null, requestedBy: 'u-1' }]
      renderPage(); search()
      expect(screen.getByText('Hay una devolución pendiente de confirmación')).toBeTruthy()
      expect(main(/Aumentar Cantidad a devolver de Pizza/).disabled).toBe(true)
      expect((screen.getByLabelText('Motivo de la devolución') as HTMLTextAreaElement).disabled).toBe(true)
      const button = main(/Solicitar devolución externa/)
      expect(button.disabled).toBe(true)
      expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Hay una devolución pendiente de confirmación; confírmala o cancélala en el historial')
      const step = within(screen.getByRole('list', { name: 'Pasos de la devolución' })).getByText('Productos').closest('li')
      expect(step?.getAttribute('data-status')).toBe('blocked')
      expect(main(/Confirmar abono/).disabled).toBe(false)
    })

    it('quien la solicitó: otra persona debe confirmarla', () => {
      pendingRefundId = 'refund-1'; actorId = 'u-1'
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null, requestedBy: 'u-1' }]
      renderPage(); search()
      const button = main(/Solicitar devolución externa/)
      expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Hay una devolución pendiente de confirmación; otra persona con permiso debe confirmarla')
      expect(screen.getByText(/^Otra persona con permiso debe confirmarla/)).toBeTruthy()
      expect(screen.queryByText(/confírmala o cancélala/)).toBeNull()
    })

    it('sin permisos de confirmar ni cancelar: pide a un supervisor', () => {
      pendingRefundId = 'refund-1'; actorId = 'u-2'
      denied = new Set(['confirmExternalSaleRefund', 'cancelSaleRefund'])
      refunds = [{ id: 'refund-1', amountMinor: '10000', status: 'PENDING_EXTERNAL', reason: 'Cliente', cashSessionId: null, requestedBy: 'u-1' }]
      renderPage(); search()
      expect(screen.getByText('Pide a un supervisor que la confirme o cancele antes de solicitar otra devolución de esta venta.')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Confirmar abono' })).toBeNull()
    })

    it('sin pendiente no bloquea', () => {
      renderPage(); search()
      expect(screen.queryByText('Hay una devolución pendiente de confirmación')).toBeNull()
      expect(main(/Aumentar Cantidad a devolver de Pizza/).disabled).toBe(false)
    })
  })

  describe('todo lo restante sin reintegro', () => {
    it('avisa cuántos productos que podrían volver al inventario no volverán', async () => {
      products = [product('line-1', 'Pizza', 2), product('line-2', 'Jugo', 1), product('line-3', 'Pan', 1)]
      lines = { 'line-1': line('line-1'), 'line-2': line('line-2', { soldQuantity: 1, remainingQuantity: 1 }), 'line-3': line('line-3', { soldQuantity: 1, remainingQuantity: 1, disabledDispositions: ['RESTOCK'] }) }
      renderPage(); search()
      fireEvent.click(screen.getByRole('tab', { name: 'Todo lo restante' }))
      expect(screen.queryByText(/no volverán? al inventario/)).toBeNull()
      await pickCondition('Dañados / no reintegrar')
      expect(screen.getByText('2 productos no volverán al inventario')).toBeTruthy()
    })
  })
})
