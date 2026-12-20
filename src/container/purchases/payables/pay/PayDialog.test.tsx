import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { PayDialog } from './PayDialog'

const mockPay = jest.fn()
const mockInvoices = { items: [] as unknown[], total: 0, loading: false, refreshing: false, errorMessage: null as string | null, refetch: jest.fn() }
let mockKeys = 0
const mockPayables = { items: [] as unknown[], total: 0, loading: false, errorMessage: null as string | null, networkError: false, refetch: jest.fn() }

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useSupplierPaymentMutations: () => ({ paySupplier: mockPay, saving: false }),
  useSupplierPayables: () => mockPayables,
  useSupplierInvoices: () => mockInvoices,
  useCashContext: () => ({ data: undefined, error: undefined, loading: false, refetch: jest.fn() }),
  useCashSessions: () => ({ data: undefined, error: undefined, loading: false, refetch: jest.fn() }),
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
    AmountInput: ({ label, disabled, onValueChange }: { label: string, disabled: boolean, onValueChange: (value: string) => void }) => h('input', { 'aria-label': label, disabled, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }),
    InputHooks: ({ title, value, disabled, onChange, 'aria-label': ariaLabel }: { title?: string, value: string, disabled: boolean, onChange: () => void, 'aria-label'?: string }) => h('input', { 'aria-label': ariaLabel ?? title, value, disabled, onChange }),
    NewSelect: ({ title, disabled }: { title: string, disabled: boolean }) => h('select', { 'aria-label': title, disabled }),
    Stepper: ({ steps, onClick }: { steps: readonly string[], onClick: (index: number) => void }) => h('nav', null, steps.map((step, index) => h('button', { key: step, onClick: () => onClick(index), type: 'button' }, `paso-${step}`))),
    getCurrencySymbol: () => '$'
  }
})

jest.mock('../../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))

const supplier = { id: 's1', name: 'Proveedor Uno', tradeName: null, document: null, payable: null }

const renderAtDistribution = (props: Partial<React.ComponentProps<typeof PayDialog>> = {}) => {
  const view = render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show {...props} />)
  fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  return view
}

beforeEach(() => {
  mockPay.mockReset()
  mockKeys = 0
  Object.assign(mockInvoices, { items: [], total: 0, loading: false, errorMessage: null })
  mockPayables.items = []
})

describe('PayDialog: idempotencia ante respuesta incierta', () => {
  it('tras un fallo de red conserva clave e input, bloquea la edición y avisa sin prometer de más', async () => {
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: true, payment: { number: 7, applied: '0.00', unapplied: '150000.00' } })
    const onClose = jest.fn()
    renderAtDistribution({ onClose })

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el pago quedó registrado')
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cambiar proveedor' })).toBeDisabled()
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
    renderAtDistribution({ onClose, onUncertainOutcome })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y verificar' }))
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('tras una respuesta definitiva del servidor el siguiente intento usa clave nueva y desbloquea', async () => {
    mockPay.mockResolvedValueOnce({ success: false, code: 'PURCHASE_CASH_INSUFFICIENT', message: 'Sin efectivo' }).mockResolvedValueOnce({ success: false, message: 'otra' })
    renderAtDistribution()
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
    renderAtDistribution()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el pago quedó registrado')
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reintentar pago' })).toBeEnabled()
  })

  it('error GraphQL normalizado es definitivo: desbloquea y muestra el mensaje real', async () => {
    mockPay.mockResolvedValueOnce({ success: false, code: 'UNAUTHENTICATED', message: 'Sesión vencida', payment: null })
    renderAtDistribution()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Sesión vencida')
    expect(screen.queryByText(/No sabemos si el pago/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Atrás' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })).toBeEnabled()
  })

  it('si el reintento de un intento incierto es rechazado, avisa que el primero pudo registrarse y pide refrescar', async () => {
    mockPay.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: false, code: 'PURCHASE_PAYMENT_EXCEEDS_BALANCE', message: 'Supera el saldo', payment: null })
    const onUncertainOutcome = jest.fn()
    renderAtDistribution({ onUncertainOutcome })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar pago' })) })
    const alerts = screen.getAllByRole('alert').map(node => node.textContent).join(' | ')
    expect(alerts).toContain('El intento anterior pudo haberse registrado: verifica en el historial antes de pagar de nuevo.')
    expect(alerts).toContain('Supera el saldo')
    expect(onUncertainOutcome).toHaveBeenCalledTimes(1)
  })
})

describe('PayDialog: gastos a crédito', () => {
  it('un proveedor solo con gastos no ofrece «Usar saldo de facturas» y avisa que se pagan desde Gastos', () => {
    mockPayables.items = [{ thirdPartyId: 's1', openInvoices: '500.00', overdue: '0.00', advances: '0.00', invoiceCount: 0, expenseCount: 2 }]
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    expect(screen.queryByRole('button', { name: /Usar saldo de facturas/ })).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('2 gasto(s) a crédito de este proveedor se pagan desde Gastos; un pago aquí no los cancela.')
    expect(screen.getByText('Deuda total')).toBeInTheDocument()
  })

  it('el saldo pagable del resumen es la suma exacta de las facturas abiertas, sin gastos', () => {
    mockPayables.items = [{ thirdPartyId: 's1', openInvoices: '900.00', overdue: '0.00', advances: '0.00', invoiceCount: 2, expenseCount: 1 }]
    mockInvoices.items = [
      { id: 'i1', thirdPartyId: 's1', number: 1, balance: '100.10', total: '100.10', dueDate: '2026-12-01' },
      { id: 'i2', thirdPartyId: 's1', number: 2, balance: '200.25', total: '200.25', dueDate: '2026-12-10' }
    ]
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    const balance = screen.getByText('Saldo de facturas').nextElementSibling?.textContent ?? ''
    expect(balance.replace(/\D/g, '')).toBe('30035')
    expect(screen.getByRole('button', { name: /Usar saldo de facturas/ })).toBeInTheDocument()
  })
})

describe('PayDialog: facturas sin cargar', () => {
  it('con error de facturas muestra el error con reintento y no permite registrar', () => {
    mockInvoices.errorMessage = 'No se pudieron cargar las facturas'
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar las facturas')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mockInvoices.refetch).toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('button', { name: /^Registrar (pago|anticipo)/ })).toBeDisabled()
  })

  it('mientras cargan las facturas no deja pasar a la distribución', () => {
    mockInvoices.loading = true
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })
})

describe('PayDialog: el pago se aplica a facturas por defecto', () => {
  const invoice = (id: string, dueDate: string, balance: string) => ({ id, thirdPartyId: 's1', number: id, prefix: null, issueDate: '2026-12-01', dueDate, total: balance, balance, status: 'OPEN' })

  it('al pasar a la distribución reparte el valor por vencimiento; si sobra, el botón dice «Registrar pago y anticipo»', () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    renderAtDistribution()
    expect(screen.getByRole('button', { name: 'Registrar pago y anticipo' })).toBeEnabled()
  })

  it('si vuelve y cambia el valor, el reparto automático se rehace con el valor nuevo', () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    renderAtDistribution()
    expect(screen.getByLabelText('Abono a la factura f1')).toHaveValue('24.00')
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('8000.00')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Abono a la factura f1')).toHaveValue('24.00')
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('4976.00')
    expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeEnabled()
  })

  it('si el comerciante escribió abonos a mano, cambiar el valor no los reemplaza', () => {
    mockInvoices.items = [invoice('f2', '2026-12-20', '8000.00'), invoice('f1', '2026-12-04', '24.00')]
    renderAtDistribution()
    fireEvent.change(screen.getByLabelText('Abono a la factura f2'), { target: { value: '100.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText('Abono a la factura f2')).toHaveValue('100.00')
  })

  it('el paso de distribución no se abre desde los pasos mientras cargan las facturas', () => {
    mockInvoices.items = [invoice('f1', '2026-12-04', '24.00')]
    mockInvoices.loading = true
    render(<PayDialog initialSupplier={supplier} onClose={jest.fn()} show />)
    fireEvent.change(screen.getByLabelText('Valor del pago*'), { target: { value: '150000' } })
    fireEvent.click(screen.getByRole('button', { name: 'paso-3. Distribución' }))
    expect(screen.queryByText('Distribución entre facturas')).not.toBeInTheDocument()
  })

  it('sin facturas abiertas el botón anuncia que se registrará un anticipo', () => {
    renderAtDistribution()
    expect(screen.getByRole('button', { name: /^Registrar anticipo de/ })).toBeInTheDocument()
  })
})
