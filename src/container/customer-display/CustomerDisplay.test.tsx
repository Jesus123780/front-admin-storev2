import { act, render, screen } from '@testing-library/react'

import { clearCustomerDisplay, publishCustomerDisplay } from './channel'
import CustomerDisplay from './CustomerDisplay'

jest.mock('pkg-components', () => ({ ...jest.requireActual('pkg-components'), ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr'>{value}</span> }))

const pay = { kind: 'pay' as const, qrValue: '000201QR', amountMinor: '4580000', typeAmount: true, payee: 'Tienda Ana', phone: null, businessKey: null }
/** jsdom no avisa a la misma ventana: se hace como la otra lo recibiría. */
const notify = () => { act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'pos:customer-display' })) }) }
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')

describe('pantalla del cliente', () => {
  beforeEach(() => { localStorage.clear(); jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  it('muestra el QR exacto, el valor a escribir y a quién se paga; al retirarlo no queda nada que escanear', () => {
    publishCustomerDisplay(pay)
    render(<CustomerDisplay />)
    expect(screen.getByTestId('qr')).toHaveTextContent('000201QR')
    expect(text()).toMatch(/escribe .*45\.800.*Tienda Ana/)
    clearCustomerDisplay()
    notify()
    expect(screen.queryByTestId('qr')).toBeNull()
  })

  it('anuncia el pago solo cuando la caja lo publica y vuelve al inicio', () => {
    render(<CustomerDisplay />)
    publishCustomerDisplay({ kind: 'paid', amountMinor: '4580000' })
    // Cerrar el panel de cobro no borra el aviso.
    clearCustomerDisplay()
    notify()
    expect(text()).toContain('Pago recibido')
    act(() => { jest.advanceTimersByTime(8100) })
    expect(text()).toContain('Bienvenido')
  })

  it('un dato ilegible no rompe la pantalla', () => {
    localStorage.setItem('pos:customer-display', '{"kind":"pay","amountMinor":"x"}')
    render(<CustomerDisplay />)
    expect(text()).toContain('Bienvenido')
  })
})
