import {
 act, fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { PayDialog } from './PayDialog'

const mockPay = jest.fn()
const mockInvoices = { items: [] as unknown[], total: 0, loading: false, refreshing: false, errorMessage: null as string | null, refetch: jest.fn() }
let mockKeys = 0
let mockSaving = false
let mockSessions: unknown[] = []
const mockQuote = jest.fn()
const mockPayables = { items: [] as unknown[], total: 0, loading: false, errorMessage: null as string | null, networkError: false, refetch: jest.fn() }

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useSupplierPaymentMutations: () => ({ paySupplier: mockPay, saving: mockSaving }),
  useSupplierPayables: () => mockPayables,
  useSupplierInvoices: () => mockInvoices,
  useSupplierSettlementQuote: (input: unknown) => mockQuote(input),
  useCashContext: () => ({ data: undefined, error: undefined, loading: false, refetch: jest.fn() }),
  useCashSessions: () => ({ data: { getCashSessions: mockSessions }, error: undefined, loading: false, refetch: jest.fn() }),
  useCashRegisters: () => ({ data: undefined }),
  useColorByLetters: () => ({ getCustomColors: () => ({ bgColor: '#eee', color: '#333', borderColor: '#ccc' }) }),
  useThirdParties: () => ({ items: [], loading: false, errorMessage: null, refetch: jest.fn() })
}))

jest.mock('pkg-components', () => {
  const ReactActual = jest.requireActual('react')
  const h = ReactActual.createElement
  return {
    ...jest.requireActual('pkg-components'),
    AwesomeModal: ({ show, children, onHide }: { show: boolean, children: unknown, onHide: () => void }) => (show ? h('div', null, children, h('button', { onClick: onHide, type: 'button' }, 'cerrar-modal')) : null),
    // Con `value` es un campo controlado (abonos); sin él conserva lo escrito (valor del pago).
    AmountInput: ({ label, disabled, onValueChange, value, 'aria-label': ariaLabel }: { label?: string, disabled: boolean, onValueChange: (value: string) => void, value?: string, 'aria-label'?: string }) => h('input', { 'aria-label': ariaLabel ?? label, disabled, ...(value === undefined ? {} : { value }), onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }),
    InputHooks: ({ title, value, disabled, onChange, 'aria-label': ariaLabel }: { title?: string, value: string, disabled: boolean, onChange: () => void, 'aria-label'?: string }) => h('input', { 'aria-label': ariaLabel ?? title, value, disabled, onChange }),
    NewSelect: ({ title, disabled, value, options, onValueChange }: { title: string, disabled: boolean, value: string, options: Array<{ value: string, label: string }>, onValueChange: (value: string) => void }) => h('select', { 'aria-label': title, disabled, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, h('option', { value: '' }), options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
    Stepper: ({ steps, onClick }: { steps: readonly string[], onClick: (index: number) => void }) => h('nav', null, steps.map((step, index) => h('button', { key: step, onClick: () => onClick(index), type: 'button' }, `paso-${step}`))),
    getCurrencySymbol: () => '$'
  }
})

// Elegir en el buscador tiene sus propias pruebas: aquí basta con recibir otro proveedor.
jest.mock('./SupplierPicker', () => ({
  ...jest.requireActual('./SupplierPicker'),
  SupplierPicker: ({ onSelect }: { onSelect: (choice: unknown) => void }) => jest.requireActual('react').createElement('button', { onClick: () => onSelect({ id: 's2', name: 'Proveedor Dos', tradeName: null, document: null, payable: null }), type: 'button' }, 'elegir-otro')
}))

jest.mock('../../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))

const supplier = { id: 's1', name: 'Proveedor Uno', tradeName: null, document: null, payable: null }

/** Deja llegar la confirmación de las facturas con el servidor. */
const settle = async () => { await act(async () => undefined) }

const renderAtDistribution = async (props: Partial<React.ComponentProps<typeof PayDialog>> = {}) => {
  const view = render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show {...props} />)
  await settle()
  fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  return view
}

/** Reconoce el anticipo, si la revisión lo pide. */
const acknowledge = () => {
  const box = screen.queryByRole('checkbox', { name: /^Confirmo que/ })
  if (!box) {return}
  fireEvent.click(box)
  fireEvent.change(screen.getByLabelText('Motivo del anticipo'), { target: { value: 'Acordado' } })
}

/** Llega a la revisión: con facturas pasa por la distribución; sin facturas «Continuar» ya lleva a revisar. */
const renderAtReview = async (props: Partial<React.ComponentProps<typeof PayDialog>> = {}) => {
  const view = await renderAtDistribution(props)
  const review = screen.queryByRole('button', { name: 'Revisar pago' })
  if (review) {fireEvent.click(review)}
  acknowledge()
  return view
}

beforeEach(() => {
  mockPay.mockReset()
  mockKeys = 0
  mockSaving = false
  mockSessions = []
  mockQuote.mockReset().mockReturnValue({ quote: null, loading: false, errorMessage: null, refetch: jest.fn() })
  mockInvoices.refetch.mockReset().mockResolvedValue({ data: { supplierInvoices: { success: true } } })
  Object.assign(mockInvoices, { items: [], total: 0, loading: false, errorMessage: null })
  mockPayables.items = []
})

describe('PayDialog: idempotencia ante respuesta incierta', () => {
  it('tras un fallo de red conserva clave e input, bloquea la edición y avisa sin prometer de más', async () => {
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, payment: { number: 7, applied: '0.00', unapplied: '150000.00' } })
    const onClose = jest.fn()
    await renderAtReview({ onClose })

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el pago quedó registrado')
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Cambiar proveedor' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cerrar y verificar' })).toBeEnabled()

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar pago' })) })
    expect(mockPay).toHaveBeenCalledTimes(2)
    expect(mockPay.mock.calls[1][0]).toBe(mockPay.mock.calls[0][0])
    expect(mockPay.mock.calls[1][1]).toEqual(mockPay.mock.calls[0][1])
    expect(mockPay.mock.calls[0][1]).toMatchObject({ thirdPartyId: 's1', method: 'BANK', amount: '150000.00', applications: [] })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cerrar en estado incierto pide refrescar historial y saldos', async () => {
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch'))
    const onClose = jest.fn()
    const onUncertainOutcome = jest.fn()
    await renderAtReview({ onClose, onUncertainOutcome })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y verificar' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('tras una respuesta definitiva del servidor el siguiente intento usa clave nueva y desbloquea', async () => {
    mockPay.mockResolvedValueOnce({ success: false, code: 'PURCHASE_CASH_INSUFFICIENT', message: 'Sin efectivo' }).mockResolvedValueOnce({ success: false, message: 'otra' })
    await renderAtReview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Sin efectivo')
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeEnabled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(mockPay.mock.calls[1][0]).not.toBe(mockPay.mock.calls[0][0])
  })
})

describe('PayDialog: respuesta del servidor (errorPolicy all)', () => {
  it('respuesta ausente (undefined) es incierta: bloquea y conserva la clave', async () => {
    mockPay.mockResolvedValueOnce(undefined)
    await renderAtReview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el pago quedó registrado')
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reintentar pago' })).toBeEnabled()
  })

  it('error GraphQL normalizado es definitivo: desbloquea y muestra el mensaje real', async () => {
    mockPay.mockResolvedValueOnce({ success: false, code: 'UNAUTHENTICATED', message: 'Sesión vencida', payment: null })
    await renderAtReview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Sesión vencida')
    expect(screen.queryByText(/No sabemos si el pago/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })).toBeEnabled()
  })

  it('si el reintento de un intento incierto es rechazado, avisa que el primero pudo registrarse y pide refrescar', async () => {
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: false, code: 'PURCHASE_PAYMENT_EXCEEDS_BALANCE', message: 'Supera el saldo', payment: null })
    const onUncertainOutcome = jest.fn()
    await renderAtReview({ onUncertainOutcome })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar pago' })) })
    const alerts = screen.getAllByRole('alert').map(node => node.textContent).join(' | ')
    expect(alerts).toContain('El intento anterior pudo haberse registrado: verifica en el historial antes de pagar de nuevo.')
    expect(alerts).toContain('Supera el saldo')
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
  })
})

describe('PayDialog: gastos a crédito', () => {
  it('un proveedor solo con gastos no ofrece «Usar saldo de facturas» y avisa que se pagan desde Gastos', async () => {
    mockPayables.items = [{ thirdPartyId: 's1', openInvoices: '500.00', overdue: '0.00', advances: '0.00', invoiceCount: 0, expenseCount: 2 }]
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    expect(screen.queryByRole('button', { name: /Usar saldo de facturas/ })).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('2 gasto(s) a crédito de este proveedor se pagan desde Gastos; un pago aquí no los cancela.')
    expect(screen.getByText('Deuda total')).toBeInTheDocument()
  })

  it('el saldo pagable del resumen es la suma exacta de las facturas abiertas, sin gastos', async () => {
    mockPayables.items = [{ thirdPartyId: 's1', openInvoices: '900.00', overdue: '0.00', advances: '0.00', invoiceCount: 2, expenseCount: 1 }]
    mockInvoices.items = [
      { id: 'i1', thirdPartyId: 's1', number: 1, balance: '100.10', total: '100.10', dueDate: '2026-12-01' },
      { id: 'i2', thirdPartyId: 's1', number: 2, balance: '200.25', total: '200.25', dueDate: '2026-12-10' }
    ]
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    const balance = screen.getByText('Saldo de facturas').nextElementSibling?.textContent ?? ''
    expect(balance.replace(/\D/g, '')).toBe('30035')
    expect(screen.getByRole('button', { name: /Usar saldo de facturas/ })).toBeInTheDocument()
  })
})

describe('PayDialog: facturas sin cargar', () => {
  it('con error de facturas muestra el error con reintento y no permite registrar', async () => {
    mockInvoices.errorMessage = 'No se pudieron cargar las facturas'
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar las facturas')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mockInvoices.refetch).toHaveBeenCalled()
    await settle()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('button', { name: 'Revisar pago' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^Registrar (pago|anticipo)/ })).toBeNull()
  })

  it('mientras cargan las facturas no deja pasar a la distribución', async () => {
    mockInvoices.loading = true
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })
})

describe('PayDialog: el pago se aplica a facturas por defecto', () => {
  const invoice = (id: string, dueDate: string, balance: string) => ({ id, thirdPartyId: 's1', number: id, prefix: null, issueDate: '2026-12-01', dueDate, total: balance, balance, status: 'OPEN' })

  it('al pasar a la distribución reparte el valor por vencimiento; si sobra, el botón dice «Registrar pago y anticipo»', async () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    await renderAtReview()
    expect(screen.getByRole('button', { name: 'Registrar pago y anticipo' })).toBeEnabled()
  })

  it('si vuelve y cambia el valor, el reparto automático se rehace con el valor nuevo', async () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    await renderAtDistribution()
    expect(screen.getByLabelText('Abono a la factura f1')).toHaveValue('24.00')
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('8000.00')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Abono a la factura f1')).toHaveValue('24.00')
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('4976.00')
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeEnabled()
  })

  it('si el comerciante escribió abonos a mano, cambiar el valor no los reemplaza', async () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    await renderAtDistribution()
    fireEvent.change(screen.getByLabelText('Abono a la factura f2'), { target: { value: '100.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('100.00')
  })

  it('el paso de distribución no se abre desde los pasos mientras cargan las facturas', async () => {
    mockInvoices.items = [invoice('f1', '2026-12-04', '24.00')]
    mockInvoices.loading = true
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    fireEvent.click(screen.getByRole('button', { name: 'paso-2. Distribución' }))
    expect(screen.queryByText('Distribución entre facturas')).not.toBeInTheDocument()
  })

  it('saldo $ 190.400,00 con pago de $ 200.000,00: la revisión y el envío coinciden al centavo', async () => {
    mockInvoices.items = [invoice('f1', '2026-12-04', '190400.00')]
    mockPay.mockResolvedValueOnce({ success: true, payment: { number: 9, applied: '190400.00', unapplied: '9600.00' } })
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '200000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    const review = screen.getByRole('region', { name: 'Revisión del pago' })
    const figure = (label: string) => within(review).getByText(label).closest('div')?.querySelector('dd')?.textContent
    expect(within(review).getByText('Vas a pagar').nextElementSibling).toHaveTextContent('$ 200.000,00')
    expect(figure('Aplicado a facturas')).toBe('$ 190.400,00')
    expect(figure('Anticipo generado')).toBe('$ 9.600,00')
    expect(figure('Saldo pendiente resultante')).toBe('$ 0,00')
    acknowledge()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar pago y anticipo' })) })
    expect(mockPay).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ amount: '200000.00', applications: [{ invoiceId: 'f1', amount: '190400.00' }], advance: { amount: '9600.00', reason: 'Acordado' } }))
  })

  it('sin facturas abiertas no pide distribuir: «Continuar» lleva a la revisión y anuncia el anticipo', async () => {
    await renderAtDistribution()
    expect(screen.queryByRole('button', { name: 'Revisar pago' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Registrar anticipo de/ })).toBeInTheDocument()
  })
})

describe('PayDialog: pago de una factura elegida en el listado', () => {
  const invoice = (id: string, balance: string, dueDate: string) => ({ id, number: Number(id), docPrefix: 'FE', docNumber: id, thirdPartyId: 's1', status: 'POSTED', issueDate: '2026-12-01', dueDate, total: balance, paid: '0.00', credited: '0.00', balance })
  const dialog = (initialInvoiceId: string | null) => <PayDialog initialInvoiceId={initialInvoiceId} initialSupplier={supplier} onClose={jest.fn()} show />
  const open = async (initialInvoiceId: string) => {
    const view = render(dialog(initialInvoiceId))
    await act(async () => undefined)
    return view
  }
  /** Lo que llega de cualquier recarga de facturas con el diálogo abierto. */
  const arrive = async (view: ReturnType<typeof render>, items: unknown[], id = '2') => {
    mockInvoices.items = items
    await act(async () => { view.rerender(dialog(id)) })
  }
  const type = (value: string) => fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value } })
  const figure = (label: string) => within(screen.getByRole('complementary', { name: 'Resumen del pago' })).getByText(label).closest('div')?.querySelector('dd')?.textContent
  const figures = () => [figure('Valor del pago'), figure('Aplicado a facturas'), figure('Anticipo generado')]
  const EMPTY = ['—', '$ 0,00', '$ 0,00']
  const PROPOSED = ['$ 100,35', '$ 100,35', '$ 0,00']
  const pay = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar pago/ })) })
    return mockPay.mock.calls[0][1]
  }
  beforeEach(() => { mockPay.mockResolvedValue({ success: true, payment: { number: 7, applied: '0.00', unapplied: '0.00' } }) })

  it('propone su saldo exacto y lo abona a ella, aunque otra venza antes', async () => {
    mockInvoices.items = [invoice('1', '500.00', '2026-12-05'), invoice('2', '100.35', '2026-12-22')]
    await open('2')
    expect(screen.getByRole('status')).toHaveTextContent('Vas a pagar la factura FE-2')
    expect(await pay()).toMatchObject({ thirdPartyId: 's1', amount: '100.35', applications: [{ invoiceId: '2', amount: '100.35' }] })
  })

  it.each([
    ['menor: abona solo a la elegida', '40', '40.00', [{ invoiceId: '2', amount: '40.00' }]],
    ['mayor: cubre la elegida y sigue por vencimiento', '150', '150.00', [{ invoiceId: '2', amount: '100.35' }, { invoiceId: '1', amount: '49.65' }]]
  ])('valor cambiado a uno %s', async (_name, value, amount, applications) => {
    mockInvoices.items = [invoice('1', '500.00', '2026-12-05'), invoice('2', '100.35', '2026-12-22')]
    await open('2')
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value } })
    const input = await pay()
    expect(input.amount).toBe(amount)
    expect(input.applications).toHaveLength(applications.length)
    expect(input.applications).toEqual(expect.arrayContaining(applications))
  })

  it('si ya no está pendiente avisa y no propone valor', async () => {
    mockInvoices.items = [invoice('1', '500.00', '2026-12-05')]
    await open('2')
    expect(screen.getByRole('alert')).toHaveTextContent('puede que ya esté pagada')
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })

  const both = (balance = '100.35') => [invoice('1', '500.00', '2026-12-05'), invoice('2', balance, '2026-12-22')]

  it('con caché visible espera la confirmación del servidor antes de proponer, y la pide una sola vez', async () => {
    let answer: (value: unknown) => void = () => undefined
    mockInvoices.refetch.mockReturnValue(new Promise(resolve => { answer = resolve }))
    mockInvoices.items = both('90.00')
    const view = await open('2')
    expect(figures()).toEqual(EMPTY)
    type('70')
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    type('')
    await arrive(view, both())
    await act(async () => { answer({ data: { supplierInvoices: { success: true } } }) })
    expect(figures()).toEqual(PROPOSED)
    expect(mockInvoices.refetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['rechazo', () => Promise.reject(new Error('Failed to fetch'))],
    ['success: false', () => Promise.resolve({ data: { supplierInvoices: { success: false } } })],
    ['sin datos', () => Promise.resolve({ data: undefined })],
    ['sin resultado', () => Promise.resolve(undefined)]
  ])('si la confirmación falla (%s) no propone, lo dice y permite reintentar', async (_name, answer) => {
    mockInvoices.refetch.mockImplementationOnce(answer)
    mockInvoices.items = both()
    await open('2')
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo confirmar el saldo')
    expect(figures()).toEqual(EMPTY)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(figures()).toEqual(PROPOSED)
  })

  it('una confirmación que llega tras cerrar no cuenta para la factura siguiente', async () => {
    let late: (value: unknown) => void = () => undefined
    mockInvoices.refetch.mockReturnValueOnce(new Promise(resolve => { late = resolve })).mockReturnValue(new Promise(() => undefined))
    mockInvoices.items = both()
    const view = await open('2')
    view.rerender(<PayDialog initialInvoiceId={null} initialSupplier={null} onClose={jest.fn()} show={false} />)
    view.rerender(dialog('1'))
    await act(async () => { late({ data: { supplierInvoices: { success: true } } }) })
    expect(figures()).toEqual(EMPTY)
  })

  it('al reabrir con otra factura propone la nueva, no la anterior', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    view.rerender(<PayDialog initialInvoiceId={null} initialSupplier={null} onClose={jest.fn()} show={false} />)
    await arrive(view, both(), '1')
    expect(figures()).toEqual(['$ 500,00', '$ 500,00', '$ 0,00'])
  })

  it('un valor escrito antes de que lleguen las facturas no se pisa', async () => {
    mockInvoices.loading = true
    const view = await open('2')
    type('40')
    mockInvoices.loading = false
    await arrive(view, both())
    expect(await pay()).toMatchObject({ amount: '40.00', applications: [{ invoiceId: '2', amount: '40.00' }] })
  })

  it.each(['80.10', '120.00'])('si el saldo cambia a %s propone el nuevo y vuelve a pedir revisión', async balance => {
    mockInvoices.items = both()
    const view = await open('2')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    await arrive(view, both(balance))
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).toBeNull()
    expect(await pay()).toMatchObject({ amount: balance, applications: [{ invoiceId: '2', amount: balance }] })
  })

  it('si la factura desaparece vacía valor y abonos: no se convierte en anticipo', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    await arrive(view, [invoice('1', '500.00', '2026-12-05')])
    expect(figures()).toEqual(EMPTY)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })

  it('un cambio de saldo no pisa el valor escrito, ni al pasar por el valor propuesto antes', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    type('50')
    await arrive(view, both('120.00'))
    expect(figure('Valor del pago')).toBe('$ 50,00')
    type('100.35')
    expect(figures()).toEqual(PROPOSED)
  })

  it('un cambio de saldo no reemplaza los abonos escritos a mano', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '30.00' } })
    await arrive(view, both('120.00'))
    expect(screen.getByLabelText('Abono a la factura 2')).toHaveValue('30.00')
  })

  it('mientras se registra no toca el pago aunque la factura desaparezca', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    mockSaving = true
    await arrive(view, [invoice('1', '500.00', '2026-12-05')])
    expect(figure('Valor del pago')).toBe('$ 100,35')
  })

  it('con el envío en curso conserva el pago; tras un rechazo definitivo lo vacía si la factura ya no está', async () => {
    let answer: (value: unknown) => void = () => undefined
    mockPay.mockReset().mockReturnValueOnce(new Promise(resolve => { answer = resolve }))
    mockInvoices.items = both()
    const view = await open('2')
    await pay()
    await arrive(view, [invoice('1', '500.00', '2026-12-05')])
    const review = screen.getByRole('region', { name: 'Revisión del pago' })
    expect(within(review).getByText('Vas a pagar').nextElementSibling).toHaveTextContent('$ 100,35')
    await act(async () => { answer({ success: false, message: 'Supera el saldo' }) })
    expect(figures()).toEqual(EMPTY)
  })

  it('el reparto automático de un proveedor no sigue activo en el siguiente', async () => {
    mockInvoices.items = [...both(), { ...invoice('3', '80.00', '2026-12-10'), thirdPartyId: 's2' }]
    await open('2')
    type('40')
    fireEvent.click(screen.getByRole('button', { name: /Cambiar/ }))
    fireEvent.click(screen.getByRole('button', { name: 'elegir-otro' }))
    await settle()
    type('60')
    expect(figure('Aplicado a facturas')).toBe('$ 0,00')
    expect(await pay()).toMatchObject({ thirdPartyId: 's2', amount: '60.00', applications: [{ invoiceId: '3', amount: '60.00' }] })
  })

  it('con un intento incierto no toca el pago; el reintento envía lo mismo', async () => {
    mockPay.mockReset().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ success: false, message: 'Supera el saldo' })
    mockInvoices.items = both()
    const view = await open('2')
    await pay()
    await arrive(view, [invoice('1', '500.00', '2026-12-05')])
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar pago' })) })
    expect(mockPay.mock.calls[1]).toEqual(mockPay.mock.calls[0])
    // Reintento rechazado: el primero pudo registrarse; el valor sigue a la vista para verificarlo.
    const review = screen.getByRole('region', { name: 'Revisión del pago' })
    expect(within(review).getByText('Vas a pagar').nextElementSibling).toHaveTextContent('$ 100,35')
  })

  it.each([
    ['50', ['$ 50,00', '$ 50,00', '$ 0,00']],
    ['150', ['$ 150,00', '$ 150,00', '$ 0,00']],
    ['700', ['$ 700,00', '$ 600,35', '$ 99,65']],
    ['', EMPTY]
  ])('al cambiar el valor a «%s» el resumen se reparte sin esperar a Continuar', async (value, expected) => {
    mockInvoices.items = both()
    await open('2')
    type('60')
    type(value)
    expect(figures()).toEqual(expected)
  })

  it('vaciar y volver a escribir el mismo valor recupera el abono', async () => {
    mockInvoices.items = both()
    await open('2')
    type('100.35')
    type('')
    type('100.35')
    expect(figures()).toEqual(PROPOSED)
  })

  it('si el campo repite su valor al remontarse conserva el reparto elegido', async () => {
    mockInvoices.items = both()
    await open('2')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Distribuir por vencimiento' }))
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    type('100.35')
    expect(await pay()).toMatchObject({ amount: '100.35', applications: [{ invoiceId: '1', amount: '100.35' }] })
  })

  it('con abonos a mano, cambiar el valor no los recalcula', async () => {
    mockInvoices.items = both()
    await open('2')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '30.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    type('150')
    expect(figures()).toEqual(['$ 150,00', '$ 30,00', '$ 120,00'])
  })

  it.each([
    ['propuesto', () => undefined, '—'],
    ['de todas las facturas', () => fireEvent.click(screen.getByRole('button', { name: /Usar saldo de facturas/ })), '—'],
    ['escrito', () => type('40'), '$ 40,00']
  ])('al cambiar de proveedor, el valor %s queda en su sitio', async (_name, prepare, expected) => {
    mockInvoices.items = both()
    await open('2')
    prepare()
    fireEvent.click(screen.getByRole('button', { name: /Cambiar/ }))
    fireEvent.click(screen.getByRole('button', { name: 'elegir-otro' }))
    expect(figures()).toEqual([expected, '$ 0,00', expected === '—' ? '$ 0,00' : expected])
  })

  it('tras «Usar saldo de facturas», bajar el valor vuelve a repartir', async () => {
    mockInvoices.items = both()
    await open('2')
    fireEvent.click(screen.getByRole('button', { name: /Usar saldo de facturas/ }))
    expect(figures()).toEqual(['$ 600,35', '$ 600,35', '$ 0,00'])
    type('110')
    expect(await pay()).toMatchObject({ amount: '110.00', applications: expect.arrayContaining([{ invoiceId: '2', amount: '100.35' }, { invoiceId: '1', amount: '9.65' }]) })
  })

  it('tras escribir abonos, «Pagar saldo completo» vuelve al reparto automático', async () => {
    mockInvoices.items = both()
    await open('2')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '30.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pagar saldo completo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    type('110')
    expect(figures()).toEqual(['$ 110,00', '$ 110,00', '$ 0,00'])
  })

  it('si hay más facturas de las que se muestran no dice que esté pagada', async () => {
    Object.assign(mockInvoices, { items: [invoice('1', '500.00', '2026-12-05')], total: 130 })
    await open('2')
    expect(screen.getByRole('alert')).toHaveTextContent('tiene 130 facturas pendientes y aquí se muestran 1')
    expect(screen.queryByText(/puede que ya esté pagada/)).toBeNull()
  })

  const only1 = () => [invoice('1', '500.00', '2026-12-05')]
  const go = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const reject = async () => {
    mockPay.mockReset().mockResolvedValueOnce({ success: false, message: 'Supera el saldo' })
    mockInvoices.items = both()
    const view = await open('2')
    await pay()
    return view
  }

  it('si tras el rechazo cambia el saldo, el motivo sigue visible en el primer paso', async () => {
    const view = await reject()
    expect(screen.getByRole('alert')).toHaveTextContent('El pago no se registró: Supera el saldo')
    await arrive(view, both('80.10'))
    expect(figure('Valor del pago')).toBe('$ 80,10')
    expect(screen.getByRole('alert')).toHaveTextContent('El pago no se registró: Supera el saldo')
  })

  it.each([
    ['el valor', () => { go('Atrás'); type('60') }],
    ['un abono', () => fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '30.00' } })],
    ['la selección', () => fireEvent.click(screen.getAllByRole('checkbox')[0])],
    ['el reparto por vencimiento', () => go('Distribuir por vencimiento')],
    ['el saldo completo', () => go('Pagar saldo completo')],
    ['la limpieza de abonos', () => go('Limpiar')]
  ])('cambiar %s retira el rechazo anterior', async (_name, change) => {
    await reject()
    go('Atrás')
    expect(screen.getByText(/Supera el saldo/)).toBeInTheDocument()
    change()
    expect(screen.queryByText(/Supera el saldo/)).toBeNull()
  })

  it('si el campo repite el mismo valor, el rechazo sigue visible', async () => {
    await reject()
    go('Atrás'); go('Atrás')
    type('100.35')
    expect(screen.getByText(/Supera el saldo/)).toBeInTheDocument()
  })

  it.each([
    ['escrito', () => type('50'), false],
    ['escrito, con la propuesta ya caducada', () => type('50'), true]
  ])('valor %s: si la factura desaparece lo conserva sin abonos y pide decidir una sola vez', async (_name, prepare, expire) => {
    mockInvoices.items = both()
    const view = await open('2')
    prepare()
    if (expire) {await arrive(view, both('120.00'))}
    go('Continuar'); go('Revisar pago')
    await arrive(view, [])
    expect(screen.queryByRole('button', { name: /^Registrar/ })).toBeNull()
    expect(figures()).toEqual(['$ 50,00', '$ 0,00', '$ 50,00'])
    expect(screen.getByRole('alert')).toHaveTextContent('puede que ya esté pagada')
    // Decide seguir con un anticipo: otra recarga no lo devuelve al primer paso.
    go('Continuar')
    await arrive(view, [])
    expect(screen.getByRole('button', { name: /^Registrar anticipo de/ })).toBeDisabled()
    acknowledge()
    expect(screen.getByRole('button', { name: /^Registrar anticipo de/ })).toBeEnabled()
  })

  it('con abonos a mano, si la factura desaparece no queda ninguno que pase a anticipo', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    type('50'); go('Continuar')
    fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '30.00' } })
    await arrive(view, only1())
    expect(figures()).toEqual(['$ 50,00', '$ 0,00', '$ 50,00'])
    expect(await pay()).toMatchObject({ amount: '50.00', applications: [{ invoiceId: '1', amount: '50.00' }] })
  })

  it('el total de «Usar saldo de facturas» se vacía si la factura elegida desaparece', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    fireEvent.click(screen.getByRole('button', { name: /Usar saldo de facturas/ }))
    await arrive(view, only1())
    expect(figures()).toEqual(EMPTY)
  })

  it('tras desaparecer la factura, cambiar el valor no reparte solo entre las demás', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    type('50')
    await arrive(view, only1())
    type('60')
    expect(figures()).toEqual(['$ 60,00', '$ 0,00', '$ 60,00'])
  })

  it('si la factura reaparece y vuelve a desaparecer, se atiende otra vez', async () => {
    mockInvoices.items = both()
    const view = await open('2')
    type('50')
    await arrive(view, only1())
    await arrive(view, both())
    go('Continuar')
    await arrive(view, only1())
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    expect(figures()).toEqual(['$ 50,00', '$ 0,00', '$ 50,00'])
  })

  it('tras rechazarse el reintento de un pago incierto solo se puede cerrar y verificar', async () => {
    mockPay.mockReset().mockResolvedValueOnce(undefined).mockResolvedValue({ success: false, message: 'Supera el saldo' })
    mockInvoices.items = both()
    await open('2')
    await pay()
    await act(async () => { go('Reintentar pago') })
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cerrar y verificar' })).toBeEnabled()
    await act(async () => { go('Registrar pago') })
    expect(mockPay).toHaveBeenCalledTimes(2)
  })
})

describe('PayDialog: pago sin factura elegida', () => {
  const invoice = (id: string, balance: string, dueDate: string) => ({ id, number: Number(id), docPrefix: 'FE', docNumber: id, thirdPartyId: 's1', status: 'POSTED', issueDate: '2026-12-01', dueDate, total: balance, paid: '0.00', credited: '0.00', balance })
  const both = () => [invoice('1', '500.00', '2026-12-05'), invoice('2', '100.35', '2026-12-22')]
  const dialog = () => <PayDialog initialSupplier={supplier} onClose={jest.fn()} show />
  const arrive = async (view: ReturnType<typeof render>, items: unknown[]) => { mockInvoices.items = items; await act(async () => { view.rerender(dialog()) }) }
  const type = (value: string) => fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value } })
  const figure = (label: string) => within(screen.getByRole('complementary', { name: 'Resumen del pago' })).getByText(label).closest('div')?.querySelector('dd')?.textContent
  const figures = () => [figure('Valor del pago'), figure('Aplicado a facturas'), figure('Anticipo generado')]
  const LOST = /Una factura de este reparto ya no aparece/

  it('con caché vacía no deja seguir como anticipo hasta que el servidor confirma las facturas', async () => {
    let answer: (value: unknown) => void = () => undefined
    mockInvoices.refetch.mockReturnValue(new Promise(resolve => { answer = resolve }))
    const view = render(dialog())
    await settle()
    type('100')
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    await arrive(view, both())
    await act(async () => { answer({ data: { supplierInvoices: { success: true } } }) })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Abono a la factura 1')).toHaveValue('100.00')
    expect(mockInvoices.refetch).toHaveBeenCalledTimes(1)
  })

  it('si la confirmación falla lo dice, bloquea y permite reintentar', async () => {
    mockInvoices.refetch.mockRejectedValueOnce(new Error('Failed to fetch'))
    await renderAtDistribution()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo confirmar el saldo')
    expect(screen.queryByRole('button', { name: /^Registrar/ })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(mockInvoices.refetch).toHaveBeenCalledTimes(2)
  })

  it('al elegir otro proveedor vuelve a confirmar', async () => {
    render(dialog())
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar proveedor' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'elegir-otro' })) })
    expect(mockInvoices.refetch).toHaveBeenCalledTimes(2)
  })

  it('si una factura del reparto desaparece en la revisión, vuelve al inicio, avisa y conserva lo demás', async () => {
    mockInvoices.items = both()
    const view = render(dialog())
    await settle()
    type('600.35')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    await arrive(view, [both()[0]])
    expect(screen.queryByRole('button', { name: /^Registrar/ })).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(LOST)
    expect(figures()).toEqual(['$ 600,35', '$ 500,00', '$ 100,35'])
    // Al corregir el valor el reparto lo sigue y no queda anticipo.
    type('500')
    expect(figures()).toEqual(['$ 500,00', '$ 500,00', '$ 0,00'])
    // Y quien sigue no es devuelto otra vez.
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    await arrive(view, [both()[0]])
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeEnabled()
  })

  it('el total de «Usar saldo de facturas» se vacía si una de ellas desaparece', async () => {
    mockInvoices.items = both()
    const view = render(dialog())
    await settle()
    fireEvent.click(screen.getByRole('button', { name: /Usar saldo de facturas/ }))
    expect(figures()).toEqual(['$ 600,35', '$ 600,35', '$ 0,00'])
    await arrive(view, [both()[0]])
    expect(figures()).toEqual(['—', '$ 0,00', '$ 0,00'])
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })

  it('un abono a mano a una factura que desaparece se retira y el de la otra se conserva', async () => {
    mockInvoices.items = both()
    const view = render(dialog())
    await settle()
    type('60')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.change(screen.getByLabelText('Abono a la factura 1'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Abono a la factura 2'), { target: { value: '40' } })
    await arrive(view, [both()[0]])
    expect(screen.getByRole('alert')).toHaveTextContent(LOST)
    expect(figures()).toEqual(['$ 60,00', '$ 20,00', '$ 40,00'])
  })

  it('con un intento incierto no toca el reparto; el reintento envía lo mismo', async () => {
    mockInvoices.items = both()
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, payment: { number: 7, applied: '600.35', unapplied: '0.00' } })
    const view = render(dialog())
    await settle()
    type('600.35')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' })) })
    await arrive(view, [both()[0]])
    expect(screen.queryByText(LOST)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar pago' })) })
    expect(mockPay.mock.calls[1]).toEqual(mockPay.mock.calls[0])
  })
})

describe('PayDialog: la caja no puede entregar el valor exacto', () => {
  const invoice = (id: string, dueDate: string, balance: string) => ({ id, thirdPartyId: 's1', number: id, docPrefix: null, docNumber: id, dueDate, total: balance, balance, status: 'OPEN' })
  const option = (kind: string, cash: string, bank: string, pending: string, advance: string, blockedReason: string | null = null) => ({ kind, available: blockedReason === null, blockedReason, cash, bank, applied: '0.00', pending, advance })
  const refetch = jest.fn()
  const quote = {
    amount: '104760.00', debt: '104760.00', cashUnit: '50.00', representable: false, difference: '10.00',
    options: [
      option('MIXED', '104750.00', '10.00', '0.00', '0.00'), option('TRANSFER', '0.00', '104760.00', '0.00', '0.00'),
      option('ROUND_DOWN', '104750.00', '0.00', '10.00', '0.00'), option('ROUND_UP', '104800.00', '0.00', '0.00', '40.00'),
      option('ADJUSTMENT', '104750.00', '0.00', '10.00', '0.00', 'Falta la política del contador')
    ]
  }
  beforeEach(() => {
    mockInvoices.items = [invoice('f6', '2026-12-04', '4760.00'), invoice('f7', '2026-12-20', '100000.00')]
    mockSessions = [{ id: 'c1', registerId: 'r1', status: 'OPEN', openedBy: 'me', businessDate: '2026-12-22', roundingUnitMinor: '5000', expectedBalanceMinor: '50000000' }]
    mockQuote.mockImplementation((input: { amount: string } | null) => ({ quote: input?.amount === quote.amount ? quote : null, loading: false, errorMessage: null, refetch }))
    mockPay.mockResolvedValue({ success: true, payment: { number: 1, applied: '0', unapplied: '0' } })
  })
  const open = async (value = '104760') => {
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    await settle()
    fireEvent.change(screen.getByLabelText('Medio de pago'), { target: { value: 'CASH' } })
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value } })
  }
  const toReview = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar pago' }))
  }
  const confirm = async (name: RegExp | string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }
  const sent = () => mockPay.mock.calls[0][1]

  it('muestra deuda, efectivo posible y diferencia; ninguna opción viene elegida y no deja seguir', async () => {
    await open()
    const panel = await screen.findByRole('region', { name: 'Diferencia de efectivo' })
    const figures = [...panel.querySelectorAll('dd')].map(node => node.textContent)
    expect(figures).toEqual(['$ 104.760,00', '$ 104.750,00', '$ 10,00'])
    const radios = within(panel).getAllByRole('radio')
    expect(radios).toHaveLength(5)
    expect(radios.every(radio => radio.getAttribute('aria-checked') === 'false')).toBe(true)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText('Elige cómo pagar la diferencia de efectivo')).toBeInTheDocument()
    expect(within(panel).getByRole('radio', { name: /Ajustar/ })).toBeDisabled()
    expect(within(panel).getByText('Falta la política del contador')).toBeInTheDocument()
  })

  it('un valor que la caja sí entrega no pregunta nada', async () => {
    await open('104750')
    expect(screen.queryByRole('region', { name: 'Diferencia de efectivo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    expect(mockQuote.mock.calls.every(([input]) => input === null)).toBe(true)
  })

  it('mixto: envía el valor exacto con las dos partes y sus soportes', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /en efectivo y .* por transferencia/ }))
    fireEvent.change(screen.getByLabelText('Soporte del efectivo'), { target: { value: 'Recibo 1' } })
    fireEvent.change(screen.getByLabelText('Soporte de la transferencia'), { target: { value: 'TRF 9' } })
    toReview()
    const review = screen.getByRole('region', { name: 'Revisión del pago' })
    expect(within(review).getByText('Sale de la caja').nextElementSibling).toHaveTextContent('$ 104.750,00')
    expect(within(review).getByText('Sale del banco').nextElementSibling).toHaveTextContent('$ 10,00')
    await confirm('Registrar pago')
    expect(sent()).toEqual({
      thirdPartyId: 's1', method: 'MIXED', amount: '104760.00', cashAmount: '104750.00', sessionId: 'c1', reference: 'Recibo 1', bankReference: 'TRF 9',
      applications: [{ invoiceId: 'f6', amount: '4760.00' }, { invoiceId: 'f7', amount: '100000.00' }]
    })
  })

  it('dejar saldo: paga lo que la caja entrega y no crea anticipo', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /^\$\s?104\.750,00 en efectivo$/ }))
    toReview()
    await confirm('Registrar pago')
    expect(sent()).toEqual({ thirdPartyId: 's1', method: 'CASH', amount: '104750.00', sessionId: 'c1', reference: null, applications: [{ invoiceId: 'f6', amount: '4760.00' }, { invoiceId: 'f7', amount: '99990.00' }] })
  })

  it('por transferencia: la caja queda por fuera', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /Todo por transferencia/ }))
    toReview()
    await confirm('Registrar pago')
    expect(sent()).toMatchObject({ method: 'BANK', amount: '104760.00', sessionId: null })
  })

  it('entregar de más: no se registra hasta confirmar el anticipo y escribir el motivo', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /^\$\s?104\.800,00 en efectivo$/ }))
    toReview()
    const register = () => screen.getByRole('button', { name: 'Registrar pago y anticipo' })
    expect(register()).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Confirmo que \$\s?40,00/ }))
    expect(register()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo del anticipo'), { target: { value: ' No había cambio ' } })
    await confirm('Registrar pago y anticipo')
    expect(sent()).toMatchObject({ method: 'CASH', amount: '104800.00', advance: { amount: '40.00', reason: 'No había cambio' } })
  })

  it('cambiar el valor retira lo elegido', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /Todo por transferencia/ }))
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '104770' } })
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '104760' } })
    expect((await screen.findAllByRole('radio')).every(radio => radio.getAttribute('aria-checked') === 'false')).toBe(true)
  })

  it('si la opción elegida deja de estar disponible hay que volver a elegir', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /en efectivo y .* por transferencia/ }))
    mockQuote.mockReturnValue({ quote: { ...quote, options: quote.options.map(item => (item.kind === 'MIXED' ? { ...item, available: false, blockedReason: 'La caja no tiene ese efectivo' } : item)) }, loading: false, errorMessage: null, refetch })
    fireEvent.change(screen.getByLabelText('Soporte del efectivo'), { target: { value: 'x' } })
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText('La caja no tiene ese efectivo')).toBeInTheDocument()
  })

  it('abonar a mano menos que un pago mixto no lo convierte en anticipo', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: /en efectivo y .* por transferencia/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.change(screen.getByLabelText('Abono a la factura f7'), { target: { value: '50000.00' } })
    expect(screen.getByRole('button', { name: 'Revisar pago' })).toBeDisabled()
    expect(screen.getByText('Un pago con dos medios debe ir completo a facturas')).toBeInTheDocument()
  })

  it('si no se pueden calcular las opciones lo dice y permite reintentar, sin dejar pagar', async () => {
    mockQuote.mockReturnValue({ quote: null, loading: false, errorMessage: 'La caja pertenece a otro operador', refetch })
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('La caja pertenece a otro operador')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })
})
