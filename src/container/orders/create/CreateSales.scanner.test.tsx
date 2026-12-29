import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { CreateSales } from './index'

/** Lo que esta prueba no mira: sirve como objeto o como tupla y conserva la referencia. */
const mockIdle: Record<PropertyKey, unknown> = { [Symbol.iterator]: function * () { yield undefined; yield mockIdle } }
const mockSeen: { sales: { scanner?: { onPayments?: () => void }, onCompositionChange?: (composition: string) => void, paymentSplitSection?: unknown, paymentConfirmationSection?: unknown }, modal?: Record<string, unknown> } = { sales: {} }
let mockSale: Record<string, unknown> = {}
const mockOpen = jest.fn()

jest.mock('@apollo/client', () => ({ ...jest.requireActual<object>('@apollo/client'), useApolloClient: () => mockIdle, useQuery: () => mockIdle }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => {
  const known: Record<string, unknown> = {
    ConfigurationScope: {}, SalesActionTypes: {}, withExtraImages: (items: unknown) => items, cartToTableItems: () => [],
    useSales: () => ({ data: { PRODUCT: [] }, cashControl: { known: true, enabled: false, methods: [], registers: [], session: null }, restPropsSalesModal: {}, checkoutPaymentMethods: [], cashSessionPaymentPolicy: {}, oneProductToComment: {}, sessionPaymentSelection: { configured: true }, values: {}, productsFood: [], pendingOrders: [], activePendingOrders: [], walletModes: [], deliveryCheckout: { ready: true, blockingMessage: null }, handleChangeFilter: jest.fn(), dispatch: jest.fn(), ...mockSale }),
    useTableFloor: () => ({ tables: [] }), useGetClients: () => [undefined, mockIdle],
    useScanFeedback: () => ({ soundEnabled: true, toggleSound: jest.fn(), playSuccess: jest.fn(), playError: jest.fn(), vibrate: jest.fn() })
  }
  return new Proxy(known, { get: (target, name) => name === '__esModule' ? true : target[String(name)] ?? (() => mockIdle) })
})
jest.mock('pkg-components', () => {
  const known: Record<string, unknown> = {
    getGlobalStyle: () => '', numberFormat: String, GenerateSales: (props: typeof mockSeen.sales) => { mockSeen.sales = props; return null }
  }
  return new Proxy(known, { get: (target, name) => name === '__esModule' ? true : target[String(name)] ?? (() => null) })
})
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: true, ready: true, can: () => true, canAny: () => true, canOperation: () => true }) }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: () => undefined, setSalesOpen: () => undefined }) }))
jest.mock('../../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: {} }) }))
jest.mock('../../../hooks/useCheckoutVoice', () => {
  const voice = new Proxy({}, { get: () => () => undefined })
  return { TOTAL_VOICE_SETTLE_MS: 0, useCheckoutVoice: () => voice }
})
jest.mock('../../ModalScanner', () => ({ ModalScanner: ({ show, mode }: { show: boolean, mode: string }) => (show ? `cámara ${mode}` : null) }))
jest.mock('./ModalSales', () => ({ ModalSales: (props: Record<string, unknown>) => { mockSeen.modal = props; return null } }))
jest.mock('../ScanLauncher', () => ({ ScanLauncher: ({ payments }: { payments: { open: () => void } }) => <button onClick={payments.open}>flotante</button> }))
jest.mock('../ScanLauncher/usePaymentCheck', () => ({ usePaymentCheck: () => ({ open: mockOpen, recheck: jest.fn(), modal: 'verificación' }) }))

describe('Venta: escáner y verificación de pagos', () => {
  it.each([[null, null], ['barcode', 'cámara barcode'], ['qr', 'cámara qr']] as const)('montada con el escáner %s', (initialScan, camera) => {
    const { container } = render(<CreateSales initialScan={initialScan} />)
    if (camera) { expect(container.textContent).toContain(camera) } else { expect(container.textContent).not.toContain('cámara') }
  })

  it('en teléfono el flotante se oculta, pero el menú de la venta ofrece verificar y la ventana sigue', () => {
    const { container } = render(<CreateSales show />)
    fireEvent.click(screen.getByText('flotante'))
    expect(mockOpen).toHaveBeenCalledTimes(1)
    act(() => { mockSeen.sales.onCompositionChange?.('compact') })
    expect(screen.queryByText('flotante')).toBeNull()
    mockSeen.sales.scanner?.onPayments?.()
    expect(mockOpen).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('verificación')
  })
})

describe('Venta con dos medios', () => {
  afterEach(() => { mockSale = {} })

  it('mientras se escribe una parte que aún no es válida, el campo sigue a la vista y no se puede confirmar', () => {
    const splitPayment = { options: [{ payId: 'c', name: 'Efectivo' }], payId: 'c', amount: '3', main: null, issue: 'Debe poder pagarse con monedas de $50.', choose: jest.fn() }
    mockSale = { splitPayment, cashCheckout: { hasItems: true, amountsValid: true, total: 85000 }, paymentConfirmationReady: false, paymentConfirmed: false }
    render(<CreateSales show />)
    expect(mockSeen.sales.paymentSplitSection).toBeTruthy()
    expect(mockSeen.sales.paymentConfirmationSection).toBeNull()
  })

  it('la revisión final dice cuánto va por cada medio', () => {
    const splitPayment = { options: [{ payId: 'c', name: 'Efectivo' }], payId: 'c', amount: '30000', part: { payId: 'c', kind: 'CASH', amountMinor: '3000000' }, main: '55000.00', issue: '', choose: jest.fn() }
    mockSale = { splitPayment, checkoutPaymentMethods: [{ id: 'n', name: 'Nequi' }], data: { PRODUCT: [], payId: 'n' }, cashCheckout: { hasItems: true, amountsValid: true, total: 85000 } }
    render(<CreateSales show />)
    expect(mockSeen.modal).toMatchObject({ paymentMethod: 'Efectivo: 30000 · Nequi: 55000', previewInput: { paymentMethod: 'Efectivo: 30000 · Nequi: 55000' } })
  })

  it('mientras se pide el QR no pide confirmar un pago recibido', () => {
    mockSale = { walletVerified: true, pendingCashReference: 'T-1', cashControl: { enabled: true, known: true, methods: [], registers: [], session: null }, cashCheckout: { hasItems: true, amountsValid: true, total: 85000 } }
    render(<CreateSales show />)
    expect(mockSeen.sales.paymentConfirmationSection).toBeNull()
  })
})
