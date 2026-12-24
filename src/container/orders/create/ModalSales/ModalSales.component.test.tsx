import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { buildPreviewReceipt } from '../receipt/financial-receipt'
import { ModalSales } from './index'

jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, children }: any) => show ? <div role='dialog'>{children}</div> : null,
  CashPaymentFields: () => <input aria-label='Efectivo recibido' />,
  InputHooks: ({ name, title, value, onChange }: { name?: string, title?: string, value?: string, onChange?: React.ChangeEventHandler<HTMLInputElement> }) => name === 'authorizationReference'
    ? <input aria-label={title} value={value} onChange={onChange} /> : null,
  Icon: () => null,
  Options: ({ active, label, children, handleClick }: { active?: boolean, label: React.ReactNode, children?: React.ReactNode, handleClick: () => void }) =>
    <div><button type='button' aria-expanded={active === true} onClick={handleClick}>{label}</button><div role='group'>{children}</div></div>,
  ToggleSwitch: ({ checked, disabled, label, onChange }: { checked: boolean, disabled?: boolean, label: string, onChange: (value: boolean) => void }) =>
    <input aria-label={label} checked={checked} disabled={disabled} role='switch' type='checkbox' onChange={event => onChange(event.target.checked)} />,
  numberFormat: (value: number) => new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value)
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { large: 'large', small: 'small' } }))
jest.mock('../modalLayers', () => ({ useModalLayer: () => 1 }))
jest.mock('../Printsale', () => ({ Prints: ({ handleSubmit }: any) => <div>{handleSubmit ? 'Acción duplicada' : 'Ticket'}</div> }))
jest.mock('../receipt/financial-receipt', () => ({ buildPreviewReceipt: jest.fn() }))

const Component = ModalSales as React.ComponentType<any>
const preview = buildPreviewReceipt as jest.Mock
const fixture = (overrides: Record<string, unknown> = {}) => ({
  print: true, setPrint: jest.fn(), delivery: false,
  paymentKind: 'cash', paymentMethod: 'Efectivo',
  data: { PRODUCT: [] }, previewInput: {},
  cashCheckout: { kind: 'cash', total: 4250, amountsValid: true, hasItems: true, canSubmit: true, received: 50000, missing: 0 },
  onCashReceivedChange: jest.fn(), handleSubmit: jest.fn(), ...overrides
})
beforeEach(() => { preview.mockReset().mockReturnValue({ canConfirm: true }) })

test('preserves a single submit action and a visible ticket', () => {
  render(<Component {...fixture()} />)
  expect(screen.getAllByRole('button', { name: 'Confirmar venta' })).toHaveLength(1)
  expect(screen.getByText('Ticket')).toBeInTheDocument()
  expect(screen.getByText(new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(4250))).toBeInTheDocument()
  expect(screen.queryByText('Acción duplicada')).not.toBeInTheDocument()
})
test('blocks a sale when receipt cannot be confirmed', () => {
  preview.mockReturnValue({ canConfirm: false })
  const props = fixture()
  render(<Component {...props} />)
  const button = screen.getByRole('button', { name: 'Confirmar venta' })
  expect(button).toBeDisabled()
  fireEvent.click(button)
  expect(props.handleSubmit).not.toHaveBeenCalled()
})
test('blocks an unconfirmed payment even with valid receipt', () => {
  const props = fixture({ cashCheckout: { kind: 'cash', total: 4250, canSubmit: false, amountsValid: true, hasItems: true, received: 50000, missing: 0 } })
  render(<Component {...props} />)
  expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeDisabled()
})
test('blocks a second submission while the first is unresolved', async () => {
  let done!: () => void
  const request = new Promise<void>(resolve => { done = resolve })
  const props = fixture({ handleSubmit: jest.fn(() => request) })
  render(<Component {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar venta' }))
  const busy = screen.getByRole('button', { name: 'Procesando…' })
  expect(busy).toBeDisabled()
  fireEvent.click(busy)
  expect(props.handleSubmit).toHaveBeenCalledTimes(1)
  await act(async () => { done(); await request })
})
test('directs attention to payment confirmation without confirming it', () => {
  render(<Component {...fixture({ cashCheckout: { kind: 'cash', total: 4250, canSubmit: false, amountsValid: true, hasItems: true, received: 50000, missing: 0 }, requiredAction: { target: 'confirmation', label: 'Ir a confirmar el pago', message: 'Confirma el pago' }, paymentConfirmationSection: <label><input type='checkbox' />Confirmo que recibí el pago.</label> })} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ir a confirmar el pago' }))
  const checkbox = screen.getByRole('checkbox')
  expect(checkbox).toHaveFocus()
  expect(checkbox).not.toBeChecked()
})
test('prevents closing or submitting while recovering an earlier payment', () => {
  render(<Component {...fixture({ pendingRecovery: true })} />)
  expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Volver' })).toBeDisabled()
})
test('PAY-5: shows the authorization reference whenever the hook offers it, even if the method name is not recognized', () => {
  const onChange = jest.fn()
  render(<Component {...fixture({ paymentKind: undefined, paymentMethod: 'Datáfono Bold',
    cashCheckout: { kind: 'non-cash', total: 4250, amountsValid: true, hasItems: true, canSubmit: true, received: 0, missing: 0 },
    authorizationReference: { visible: true, value: '', onChange } })} />)
  fireEvent.change(screen.getByLabelText('Referencia de autorización'), { target: { value: 'AUT-9' } })
  expect(onChange).toHaveBeenCalledWith('AUT-9')
})
test('PAY-5: the authorization reference is optional: card/transfer without it can be confirmed', () => {
  const props = { cashCheckout: { kind: 'non-cash', total: 1899, amountsValid: true, hasItems: true, canSubmit: true, received: 0, missing: 0 } }
  render(<Component {...fixture({ ...props, authorizationReference: { visible: true, value: '', onChange: jest.fn() } })} />)
  expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeEnabled()
  expect(screen.getByLabelText('Referencia de autorización')).not.toBeRequired()
  expect(screen.queryByText('Ingresa la referencia de autorización del datáfono o de la transferencia')).toBeNull()
})

test('D-13: avisa sin bloquear los productos sin clasificación tributaria, con su nombre', () => {
  const PRODUCT = [
    { pId: 'p1', pName: 'Pan', unclassifiedTax: true },
    { pId: 'p1', pName: 'Pan', unclassifiedTax: true },
    { pId: 'p2', pName: 'Café', unclassifiedTax: false },
    { pId: 'p3', pName: 'Jugo', unclassifiedTax: true }
  ]
  render(<Component {...fixture({ data: { PRODUCT } })} />)
  expect(screen.getByText('2 producto(s) sin clasificación tributaria: se venden como no gravados. Clasifícalos en Productos.')).toBeInTheDocument()
  expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Pan', 'Jugo'])
  expect(screen.queryByText('Café')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeEnabled()
})
test('D-13: sin productos sin clasificar no muestra el aviso', () => {
  render(<Component {...fixture({ data: { PRODUCT: [{ pId: 'p2', pName: 'Café' }] } })} />)
  expect(screen.queryByText(/sin clasificación tributaria/)).not.toBeInTheDocument()
})

test('permite apagar la impresión de esta venta antes de pagar y la bloquea durante el registro', () => {
  const onChange = jest.fn()
  const props = fixture({ receiptPrintOption: { automatic: true, storeDefault: true, onChange } })
  const { rerender } = render(<Component {...props} />)
  const toggle = screen.getByRole('switch', { name: 'Imprimir al confirmar esta venta' })
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith(false)
  expect(props.handleSubmit).not.toHaveBeenCalled()
  rerender(<Component {...props} paymentBusy />)
  expect(toggle).toBeDisabled()
})
test('una propina que deja el total sin pago exacto en efectivo ofrece aceptar el redondeo en el propio modal', () => {
  const message = 'El total $36.568,46 no se puede pagar exacto en efectivo (la moneda mínima es $50; admite $36.550 o $36.600).'
  const accept = jest.fn()
  const props = fixture({
    cashCheckout: { kind: 'cash', total: 36568.46, canSubmit: false, amountsValid: true, hasItems: true, received: null, missing: 0, message },
    roundingSection: <button type='button' onClick={accept}>Redondear a $36.550</button>,
    roundingMessage: message
  })
  render(<Component {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Redondear a $36.550' }))
  expect(accept).toHaveBeenCalledTimes(1)
  // El mensaje de bloqueo no se duplica: la sección de redondeo ya lo explica con su acción.
  expect(screen.queryByText(message)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeDisabled()
})
test('sin sección de redondeo el bloqueo del total sigue visible', () => {
  const message = 'El total $36.568,46 no se puede pagar exacto en efectivo.'
  render(<Component {...fixture({
    cashCheckout: { kind: 'cash', total: 36568.46, canSubmit: false, amountsValid: true, hasItems: true, received: null, missing: 0, message },
    roundingMessage: message
  })} />)
  expect(screen.getByText(message)).toBeInTheDocument()
})

test('redondeo de efectivo aceptado: el pie muestra lo que se cobra y la venta registrada', () => {
  render(<Component {...fixture({ cashCheckout: { kind: 'cash', total: 100.5, payable: 100, rounding: -0.5, amountsValid: true, hasItems: true, canSubmit: true, received: 100, missing: 0 } })} />)
  expect(screen.getByText('A cobrar en efectivo')).toBeInTheDocument()
  expect(screen.getByText('Importe de la venta').nextSibling?.textContent).toMatch(/100,50/)
  expect(screen.getByText('Redondeo de efectivo').nextSibling?.textContent).toMatch(/−.*0,50/)
  expect(screen.queryByText('Total a cobrar en POS')).toBeNull()
})

test('sin redondeo: el pie sigue mostrando el total a cobrar en POS', () => {
  render(<Component {...fixture({ cashCheckout: { kind: 'cash', total: 100.5, payable: 100.5, rounding: 0, amountsValid: true, hasItems: true, canSubmit: true, received: 100.5, missing: 0 } })} />)
  expect(screen.getByText('Total a cobrar en POS')).toBeInTheDocument()
  expect(screen.queryByText('Importe de la venta')).toBeNull()
})

test('redondeo a favor del comercio: el pie muestra el efectivo redondeado hacia arriba', () => {
  render(<Component {...fixture({ cashCheckout: { kind: 'cash', total: 100.4, payable: 150, rounding: 49.6, amountsValid: true, hasItems: true, canSubmit: true, received: 150, missing: 0 } })} />)
  expect(screen.getByText('A cobrar en efectivo').nextSibling?.textContent).toMatch(/150,00/)
  expect(screen.getByText('Redondeo de efectivo').nextSibling?.textContent).toMatch(/\+.*49,60/)
})

test('secciones: plegadas si no requieren acción; las pendientes quedan abiertas y no se pueden cerrar', () => {
  render(<Component {...fixture({ deliverySectionSummary: 'Configurar', deliverySectionRequired: true })} />)
  const delivery = screen.getByRole('button', { name: /^Entrega/ })
  expect(delivery).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(delivery)
  expect(delivery).toHaveAttribute('aria-expanded', 'true')
  const payment = screen.getByRole('button', { name: /^Medio de pago/ })
  expect(payment).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(payment)
  expect(payment).toHaveAttribute('aria-expanded', 'true')
})
