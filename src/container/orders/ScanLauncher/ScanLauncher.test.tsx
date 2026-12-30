import {
  act, fireEvent, render, renderHook, screen
} from '@testing-library/react'
import type { WalletCheckout } from 'npm-pkg-hook'

import { checkResult } from './check-result'
import { ScanLauncher } from './index'
import { PaymentCheckModal } from './PaymentCheckModal'
import { RECHECK_MS, usePaymentCheck } from './usePaymentCheck'
import { useScannerModal } from './useScannerModal'

const mockState = {
  denied: [] as string[], setup: undefined as unknown, previous: undefined as unknown, options: {} as { skip?: boolean, fetchPolicy?: string }, refetch: jest.fn(async () => undefined),
  session: null as { id: string, status: string, openedBy: string } | null, admin: {} as Record<string, unknown>
}

jest.mock('@apollo/client', () => ({
  ...jest.requireActual<object>('@apollo/client'),
  // Los datos siguen ahí aunque se omita la consulta: el permiso se comprueba aparte.
  useQuery: (_query: unknown, options: { skip: boolean, fetchPolicy: string }) => { mockState.options = options; return { data: mockState.setup, previousData: mockState.previous, refetch: mockState.refetch } }
}))
jest.mock('next/dynamic', () => () => () => 'verificación abierta')
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDateTime: () => 'hoy' }),
  useCashPOS: () => ({ session: mockState.session, access: { actorId: 'ana' } }),
  useStore: () => [{ idStore: 's1' }],
  useWalletAdmin: () => mockState.admin
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string, type = 'MUTATION') => !mockState.denied.includes(`${type}:${name}`) }) }))

const attempt = { id: 'a1', amountMinor: '100000', status: 'PENDING', qrValue: 'q', reference: 'R', transactionId: null, unconfirmed: false, lastCode: null, createdAt: '' }
const checkout = (over: object = {}, tried: object = {}) => ({
  id: 'c1', saleReference: 'T-1', mode: 'VERIFIED', status: 'OPEN', saleTotalMinor: '100000', walletTotalMinor: '100000', receivedMinor: '0', outstandingMinor: '100000', saleId: null, problem: null,
  environment: 'QA', createdAt: '', attempt: { ...attempt, ...tried }, attempts: [{ ...attempt, ...tried }], receipts: [], ...over
}) as unknown as WalletCheckout
const paid = { receivedMinor: '100000', outstandingMinor: '0' }

const PENDING_LIST = 'QUERY:walletPendingCheckouts'
const CONSULT = 'MUTATION:refreshWalletCheckout'
const previousWalletFlag = process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED

describe('Botón de escaneo · verificar pagos', () => {
  const enabled = { walletPaymentSetup: { enabled: true, manual: null } }
  const Harness = ({ onIntent }: { onIntent?: () => void }) => {
    const payments = usePaymentCheck()
    return <><ScanLauncher onIntent={onIntent} onOpenBarcodeModal={jest.fn()} onOpenQRModal={jest.fn()} payments={payments} />{payments.modal}</>
  }
  const launcher = (onIntent?: () => void) => render(<Harness onIntent={onIntent} />)
  const option = () => screen.queryByTitle('Verificar pago con QR de Nequi')
  let now = 0
  beforeEach(() => {
    process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = 'true'
    now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    mockState.refetch.mockClear()
    Object.assign(mockState, { denied: [], setup: enabled, previous: undefined })
  })
  afterEach(() => {
    jest.restoreAllMocks()
    if (previousWalletFlag === undefined) delete process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED
    else process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = previousWalletFlag
  })

  it('sin habilitación QR omite la consulta y no ofrece verificar pagos', () => {
    process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = 'false'
    launcher()
    expect(mockState.options.skip).toBe(true)
    expect(option()).toBeNull()
    now += RECHECK_MS
    fireEvent.focus(window)
    expect(mockState.refetch).not.toHaveBeenCalled()
  })

  it.each([
    ['cuenta verificada', [], { enabled: true, manual: null }, true], ['QR fijo activo', [], { enabled: false, manual: { active: true } }, true],
    ['QR fijo retirado', [], { enabled: false, manual: { active: false } }, false], ['sin cuenta', [], { enabled: false, manual: null }, false],
    ['sin poder ver los cobros', [PENDING_LIST], { enabled: true, manual: null }, false], ['sin poder consultarlos', [CONSULT], { enabled: true, manual: null }, false]
  ])('%s', (_name, denied, walletPaymentSetup, offered) => {
    Object.assign(mockState, { denied, setup: { walletPaymentSetup } })
    const view = launcher()
    // Con caché pisaría la configuración completa que leen la caja y Finanzas.
    expect(mockState.options).toMatchObject({ skip: denied.length > 0, fetchPolicy: 'no-cache' })
    expect(option() !== null).toBe(offered)
    if (offered) {
      fireEvent.click(option() as HTMLElement)
      expect(view.container.textContent).toContain('verificación abierta')
    }
  })

  it('al volver a la ventana consulta de nuevo la cuenta, sin repetir en cada cambio', () => {
    const view = launcher()
    fireEvent.focus(window)
    expect(mockState.refetch).not.toHaveBeenCalled()
    now += RECHECK_MS
    fireEvent.focus(window)
    fireEvent(document, new Event('visibilitychange'))
    expect(mockState.refetch).toHaveBeenCalledTimes(1)
    now += RECHECK_MS
    fireEvent(document, new Event('visibilitychange'))
    expect(mockState.refetch).toHaveBeenCalledTimes(2)
    now += RECHECK_MS
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    fireEvent(document, new Event('visibilitychange'))
    expect(mockState.refetch).toHaveBeenCalledTimes(2)
    visibility.mockRestore()
    view.unmount()
    fireEvent.focus(window)
    fireEvent(document, new Event('visibilitychange'))
    expect(mockState.refetch).toHaveBeenCalledTimes(2)
  })

  it('sin permiso no consulta al volver', () => {
    mockState.denied = [CONSULT]
    launcher()
    now += RECHECK_MS
    fireEvent.focus(window)
    expect(mockState.refetch).not.toHaveBeenCalled()
  })

  it('una consulta fallida no retira la opción ya ofrecida', () => {
    Object.assign(mockState, { setup: undefined, previous: enabled })
    launcher()
    expect(option()).not.toBeNull()
  })

  it('acercarse al botón avisa y revisa la cuenta', () => {
    const onIntent = jest.fn()
    launcher(onIntent)
    now += RECHECK_MS
    fireEvent.pointerOver(screen.getByLabelText('Abrir opciones de escaneo'))
    expect(onIntent).toHaveBeenCalledTimes(1)
    fireEvent.focus(screen.getByLabelText('Abrir opciones de escaneo'))
    expect(onIntent).toHaveBeenCalledTimes(2)
    expect(mockState.refetch).toHaveBeenCalledTimes(1)
  })
})

describe('Escáner pedido antes de montar la venta', () => {
  it.each([[null, false, 'barcode'], ['barcode', true, 'barcode'], ['qr', true, 'qr']] as const)('%s', (initial, open, mode) => {
    const { result } = renderHook(() => useScannerModal(initial))
    expect([result.current.showScanner, result.current.scannerMode]).toEqual([open, mode])
  })

  it('después cada botón abre su modo', () => {
    const { result } = renderHook(() => useScannerModal(null))
    act(() => { result.current.openQrScanner() })
    expect([result.current.showScanner, result.current.scannerMode]).toEqual([true, 'qr'])
    act(() => { result.current.openBarcodeScanner() })
    expect(result.current.scannerMode).toBe('barcode')
  })
})

const partial = { receivedMinor: '40000', outstandingMinor: '60000' }
const tries = (...list: object[]) => ({ attempts: list.map((item, index) => ({ ...attempt, id: `a${index}`, ...item })) })
const text = (value: WalletCheckout) => checkResult(value).message.replace(/\s/g, ' ')

describe('Resultado de consultar un cobro', () => {
  it.each([
    ['pagado y registrado', checkout({ ...paid, status: 'COMPLETED' }), 'Pago confirmado'],
    ['pagado sin venta', checkout(paid), 'Pago confirmado, venta sin registrar'],
    ['abono', checkout(partial), 'Pago parcial'],
    ['abono con el resto en duda', checkout(partial, { unconfirmed: true }), 'Nequi no respondió'],
    ['pendiente', checkout(), 'Pago sin confirmar'],
    ['soltado que aún se puede pagar', checkout({}, { status: 'RELEASED' }), 'Pago sin confirmar'],
    ['sin respuesta', checkout({}, { unconfirmed: true }), 'Nequi no respondió'],
    ['sin respuesta tras muchos fallos', checkout({}, { status: 'REVERSAL_REQUIRED', unconfirmed: true }), 'Nequi no respondió'],
    ['generando', checkout({}, { status: 'REQUESTING' }), 'Generando el QR'],
    ['cancelado', checkout({}, { status: 'CANCELLED', unconfirmed: true }), 'Sin QR vigente'],
    ['fallido', checkout({}, { status: 'FAILED' }), 'Sin QR vigente'],
    ['devuelto', checkout({}, { status: 'REVERSED', unconfirmed: true }), 'Sin QR vigente'],
    ['sin intentos', checkout({ attempt: null, attempts: [] }), 'Sin QR vigente'],
    ['intento por revisar', checkout({}, { status: 'REVIEW' }), 'Pago por revisar'],
    ['por reversar', checkout({}, { status: 'REVERSAL_REQUIRED' }), 'Pago por revisar'],
    ['reversando', checkout({}, { status: 'REVERSING' }), 'Pago por revisar'],
    ['cobro por revisar', checkout({ ...paid, status: 'REVIEW' }, { status: 'APPROVED' }), 'Pago por revisar'],
    ['registrado con otro por revisar', checkout({ ...paid, status: 'COMPLETED' }, { status: 'REVIEW' }), 'Venta registrada, pago por revisar'],
    ['registrado con otro por reversar', checkout({ ...paid, status: 'COMPLETED' }, { status: 'REVERSAL_REQUIRED' }), 'Venta registrada, pago por revisar'],
    ['registrado con otro reversando', checkout({ ...paid, status: 'COMPLETED' }, { status: 'REVERSING' }), 'Venta registrada, pago por revisar'],
    ['registrado con saldo', checkout({ ...partial, status: 'COMPLETED' }, { status: 'APPROVED' }), 'Venta registrada, pago por revisar'],
    ['cerrado', checkout({ status: 'CANCELLED' }, { status: 'CANCELLED' }), 'Cobro cerrado'],
    ['cerrado con un pago tardío', checkout({ status: 'CANCELLED' }, { status: 'REVIEW' }), 'Pago por revisar'],
    ['QR fijo', checkout({ mode: 'MANUAL', attempt: null, attempts: [] }), 'Sin confirmar']
  ])('%s', (_name, value, title) => {
    const result = checkResult(value)
    expect(result.title).toBe(title)
    // Verde solo con el dinero completo y la venta registrada.
    expect(result.type === 'success').toBe(title === 'Pago confirmado')
  })

  it('los importes son los del servidor', () => {
    expect(text(checkout({ ...paid, status: 'COMPLETED' }))).toMatch(/Se recibieron \$ ?1\.000,00 y la venta T-1 quedó registrada/)
    expect(text(checkout(partial, { status: 'CANCELLED' }))).toMatch(/Se recibieron \$ ?400,00 de T-1\. Faltan \$ ?600,00\./)
    expect(text(checkout(partial))).toMatch(/Según la última consulta, faltan \$ ?600,00/)
  })

  it('un abono con otro intento en duda no deja cobrar el saldo', () => {
    const older = checkout({ ...partial, attempt: { ...attempt, status: 'CANCELLED' }, ...tries({ status: 'APPROVED' }, { status: 'RELEASED', unconfirmed: true }, { status: 'CANCELLED' }) })
    expect(text(older)).toMatch(/Se recibieron \$ ?400,00 de T-1\. Nequi no respondió por el resto\. No cobres los \$ ?600,00 que faltan hasta confirmarlo/)
  })

  it('sin respuesta tras muchos fallos: se sigue consultando y no se cobra de nuevo', () => {
    expect(text(checkout({}, { status: 'REVERSAL_REQUIRED', unconfirmed: true }))).toMatch(/No cobres de nuevo: se sigue consultando/)
  })

  it('sin confirmar no presenta la consulta como inmediata', () => {
    expect(text(checkout())).toMatch(/^Según la última consulta, .*repite la consulta en unos minutos/)
  })

  it('con la venta registrada no manda retener la compra', () => {
    const late = text(checkout({ ...paid, status: 'COMPLETED', ...tries({ status: 'REVIEW' }, { status: 'APPROVED' }) }))
    expect(late).toContain('La venta T-1 ya quedó registrada')
    expect(late).not.toContain('No entregues')
  })

  it('por revisar dice el motivo del servidor y no manda retener la compra', () => {
    const covered = text(checkout({ ...paid, status: 'REVIEW', problem: 'La venta ya se había pagado.' }, { status: 'APPROVED' }))
    expect(covered).toBe('La venta ya se había pagado. Finanzas debe revisar el cobro T-1 antes de cobrar de nuevo.')
  })

  it('pagado sin venta avisa también de otro pago por revisar', () => {
    expect(text(checkout({ ...paid, ...tries({ status: 'REVIEW' }, { status: 'APPROVED' }) }))).toMatch(/falta registrar la venta T-1\. Además, hay otro pago por revisar/)
  })

  it('soltado: avisa de que ese QR todavía se puede pagar', () => {
    expect(text(checkout({ status: 'CANCELLED' }, { status: 'RELEASED', unconfirmed: true }))).toContain('Si alguien alcanzó a pagar ese QR, quedará por revisar')
  })
})

describe('Modal de verificación', () => {
  const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
  const consult = async () => { await press('Consultar a Nequi') }
  const answer = (value: WalletCheckout) => jest.fn(async () => ({ ok: true, data: value }))
  const shown = () => document.body.textContent
  const open = () => render(<PaymentCheckModal onHide={jest.fn()} />)
  /** La lista trae otra cosa en su siguiente lectura. */
  const list = (view: ReturnType<typeof open>, pending: WalletCheckout[], pendingError = '') => {
    mockState.admin = { ...mockState.admin, pending, pendingError }
    view.rerender(<PaymentCheckModal onHide={jest.fn()} />)
  }
  const done = checkout({ ...paid, status: 'COMPLETED' }, { status: 'APPROVED' })
  const unsettled = checkout(paid, { status: 'APPROVED' })
  beforeEach(() => {
    mockState.denied = []
    mockState.session = { id: 'caja-1', status: 'OPEN', openedBy: 'ana' }
    mockState.admin = { loading: false, setup: null, setupError: '', pending: [checkout()], pendingError: '', running: '', refresh: answer(done) }
  })

  it('consulta el cobro y el resultado sigue visible cuando sale de la lista', async () => {
    const view = open()
    await consult()
    expect(mockState.admin.refresh).toHaveBeenCalledWith('c1')
    // La lista tarda en refrescar: el estado viejo no borra la respuesta.
    expect(shown()).toContain('la venta T-1 quedó registrada')
    list(view, [])
    expect(shown()).toContain('la venta T-1 quedó registrada')
  })

  it('confirmado por detrás: retira «no entregues» y manda a Ventas', async () => {
    mockState.admin.refresh = answer(checkout())
    const view = open()
    await consult()
    expect(shown()).toContain('No entregues la compra con un comprobante')
    list(view, [])
    expect(shown()).not.toContain('No entregues la compra con un comprobante')
    expect(shown()).toContain('El cobro T-1 cambió después de tu consulta. Revísalo en Ventas')
  })

  it.each([
    ['estado', checkout({}, { status: 'CANCELLED' })], ['importe recibido', checkout({ ...partial })]
  ])('retira el aviso si el cobro cambia de %s en la lista', async (_name, next) => {
    mockState.admin.refresh = answer(checkout())
    const view = open()
    await consult()
    list(view, [next])
    expect(shown()).not.toContain('Pago sin confirmar')
  })

  it('volver al estado anterior a la consulta también es un cambio', async () => {
    const doubt = checkout({}, { unconfirmed: true })
    mockState.admin.refresh = answer(doubt)
    const view = open()
    await consult()
    list(view, [doubt])
    expect(shown()).toContain('No cobres de nuevo')
    list(view, [checkout()])
    expect(shown()).not.toContain('No cobres de nuevo')
  })

  it('un verde se retira si después llega otro pago por revisar', async () => {
    const view = open()
    await consult()
    list(view, [])
    list(view, [checkout({ ...paid, status: 'COMPLETED' }, { status: 'REVIEW' })])
    expect(shown()).not.toContain('Pago confirmado')
  })

  it('una lista que no se pudo leer no dice que el cobro cambió', async () => {
    mockState.admin.refresh = answer(checkout())
    const view = open()
    await consult()
    list(view, [], 'Sin conexión')
    expect(shown()).toContain('Pago sin confirmar')
    expect(shown()).not.toContain('El cobro cambió')
  })

  it('registrar la venta cambia «falta registrar» por el resultado', async () => {
    Object.assign(mockState.admin, { pending: [unsettled], refresh: answer(unsettled), retrySettlement: answer(done) })
    open()
    await consult()
    expect(shown()).toContain('falta registrar la venta T-1')
    await press('Registrar la venta')
    expect(mockState.admin.retrySettlement).toHaveBeenCalledWith('c1', 'caja-1')
    expect(shown()).not.toContain('falta registrar la venta')
    expect(shown()).toContain('la venta T-1 quedó registrada')
  })

  it('si la acción siguiente falla no queda el aviso anterior', async () => {
    const refresh = jest.fn().mockResolvedValueOnce({ ok: true, data: checkout() }).mockResolvedValueOnce({ ok: false, message: 'Sin conexión' })
    mockState.admin.refresh = refresh
    open()
    await consult()
    expect(shown()).toContain('Pago sin confirmar')
    await consult()
    expect(shown()).toContain('Sin conexión')
    expect(shown()).not.toContain('Pago sin confirmar')
  })

  it('soltar el cobro dice cómo quedó', async () => {
    mockState.admin.release = answer(checkout({ status: 'CANCELLED' }, { status: 'RELEASED' }))
    open()
    await press('Cobrar de otra forma')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'paga en efectivo' } })
    await press('Cobrar de otra forma')
    expect(mockState.admin.release).toHaveBeenCalledWith('c1', 'paga en efectivo')
    expect(shown()).toContain('El cobro T-1 se cerró sin un pago confirmado')
  })

  it('pedir el reverso dice cómo quedó', async () => {
    Object.assign(mockState.admin, { pending: [checkout({}, { status: 'REVIEW' })], reverse: answer(checkout({}, { status: 'REVERSED' })) })
    open()
    await press('Pedir reverso')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '3001234567' } })
    await press('Pedir reverso')
    expect(mockState.admin.reverse).toHaveBeenCalledWith('a1', '3001234567')
    expect(shown()).toContain('no tiene un QR vigente')
  })

  it('un QR fijo se confirma a mano desde aquí', async () => {
    const manual = { mode: 'MANUAL', attempt: null, attempts: [] }
    Object.assign(mockState.admin, {
      pending: [checkout(manual)], confirmManual: answer(checkout({ ...manual, ...paid, status: 'COMPLETED' })),
      setup: { enabled: false, canConfirm: true, manual: { active: true, payId: 'p1', qrValue: 'q', holderName: 'Ana' }, settings: { allowPartial: true, requireReference: false, showOnDisplay: true, voice: true, confirmBy: 'COLLECT', holdMinutes: 60, advancePosting: false } }
    })
    open()
    expect(screen.queryByRole('button', { name: 'Consultar a Nequi' })).toBeNull()
    await press('Confirmar pago')
    fireEvent.change(screen.getByRole('textbox', { name: /Referencia/ }), { target: { value: 'M123' } })
    fireEvent.click(screen.getByRole('checkbox'))
    await press('Confirmar pago')
    expect(mockState.admin.confirmManual).toHaveBeenCalledWith('c1', { received: '1000.00', reference: 'M123' }, 'caja-1')
    expect(shown()).toContain('la venta T-1 quedó registrada')
  })

  it.each([['de otra persona', { id: 'caja-1', status: 'OPEN', openedBy: 'luis' }], ['cerrada', { id: 'caja-1', status: 'CLOSED', openedBy: 'ana' }]])('no registra la venta con una caja %s', (_name, session) => {
    mockState.session = session
    mockState.admin.pending = [unsettled]
    open()
    expect(screen.getByRole('button', { name: 'Registrar la venta' })).toBeDisabled()
  })

  it('un fallo no se presenta como pago', async () => {
    mockState.admin.refresh = jest.fn(async () => ({ ok: false, message: 'Sin conexión' }))
    open()
    await consult()
    expect(shown()).toContain('Sin conexión')
    expect(shown()).not.toContain('Pago confirmado')
  })

  it('una lista vacía no afirma que no hay cobros; si falló, dice el error', () => {
    mockState.admin.pending = []
    const view = open()
    expect(screen.getByText(/Si acabas de iniciar un cobro, espera unos segundos.*comprueba la venta en Ventas/)).toBeInTheDocument()
    expect(shown()).not.toContain('No hay cobros')
    list(view, [], 'El servidor no respondió')
    expect(shown()).toContain('El servidor no respondió')
    expect(screen.queryByText(/Si acabas de iniciar un cobro/)).toBeNull()
  })

  it('muestra que la configuración no se pudo leer', () => {
    mockState.admin.setupError = 'Sin acceso a la configuración'
    open()
    expect(shown()).toContain('Sin acceso a la configuración')
  })
})
