import {
  addDays, daysBetween, dueInfo, invoiceStatus, mediumDate, paymentProgress, paymentStatus, shortDate, toMinor
} from './invoice-format'

jest.mock('pkg-components', () => ({ formatExactMoney: (value: string) => `$ ${value}`, getNumberLocale: () => 'es-CO' }))

describe('formato de facturas', () => {
  it('fechas cortas sin conectores ni desplazamiento por zona horaria', () => {
    expect(shortDate('2026-12-18')).toBe('18 dic')
    expect(mediumDate('2026-01-01')).toBe('1 ene 2026')
    expect(shortDate('no-es-fecha')).toBe('no-es-fecha')
  })

  it('días y suma de plazo iguales a dueDateOf del backend', () => {
    expect(daysBetween('2026-12-18', '2026-12-31')).toBe(13)
    expect(daysBetween('2026-12-18', '2026-12-01')).toBe(-17)
    expect(addDays('2026-12-01', 30)).toBe('2026-12-31')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })

  it('centavos exactos desde el texto del backend', () => {
    expect(toMinor('1428.00')).toBe(BigInt(142800))
    expect(toMinor('-0.5')).toBe(BigInt(-50))
    expect(toMinor('1,2')).toBeNull()
  })

  it('vencimiento solo cuenta con saldo pendiente; anulada y pagada no vencen', () => {
    const today = '2026-12-18'
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '0.00', balance: '10.00', dueDate: '2026-12-15' }, today)).toMatchObject({ tone: 'overdue', label: 'Vencida hace 3 d' })
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '0.00', balance: '10.00', dueDate: today }, today)).toMatchObject({ tone: 'soon', label: 'Vence hoy' })
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '0.00', balance: '10.00', dueDate: '2026-12-25' }, today)).toMatchObject({ tone: 'soon', label: 'Vence en 7 d' })
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '0.00', balance: '10.00', dueDate: '2026-12-26' }, today).tone).toBe('current')
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '0.00', balance: '0.00', dueDate: '2026-12-01' }, today).tone).toBe('settled')
    expect(dueInfo({ status: 'VOIDED', paid: '0.00', credited: '0.00', balance: '0.00', dueDate: '2026-12-01' }, today).tone).toBe('voided')
    expect(dueInfo({ status: 'POSTED', paid: '100.00', credited: '0.00', balance: '0.00', dueDate: '2026-12-01' }, today)).toMatchObject({ tone: 'settled', label: 'Pagada' })
    expect(dueInfo({ status: 'POSTED', paid: '0.00', credited: '100.00', balance: '0.00', dueDate: '2026-12-01' }, today)).toMatchObject({ tone: 'settled', label: 'Acreditada' })
  })

  it('estado financiero: pagada, parcial, por pagar, vencida y anulada', () => {
    const today = '2026-12-18'
    const base = { status: 'POSTED', total: '100.00', paid: '0.00', credited: '0.00', dueDate: '2026-12-30' }
    expect(invoiceStatus({ ...base, paid: '100.00', balance: '0.00' }, today)).toEqual({ label: 'Pagada', tone: 'success' })
    expect(invoiceStatus({ ...base, paid: '60.00', balance: '40.00' }, today).label).toBe('Abono parcial')
    expect(invoiceStatus({ ...base, balance: '100.00' }, today).label).toBe('Por pagar')
    expect(invoiceStatus({ ...base, balance: '100.00', dueDate: '2026-12-01' }, today).label).toBe('Vencida')
    expect(invoiceStatus({ ...base, status: 'VOIDED', balance: '0.00' }, today).label).toBe('Anulada')
  })

  it('una nota crédito reduce el saldo sin contar como abono', () => {
    const today = '2026-12-18'
    const base = { status: 'POSTED', total: '100.00', paid: '0.00', credited: '0.00', dueDate: '2026-12-30' }
    // Acreditada al 100 % sin pagos: no es «Pagada».
    expect(invoiceStatus({ ...base, credited: '100.00', balance: '0.00' }, today)).toEqual({ label: 'Acreditada', tone: 'success' })
    // Crédito parcial sin pagos: sigue por pagar (o vencida), no «Abono parcial».
    expect(invoiceStatus({ ...base, credited: '30.00', balance: '70.00' }, today)).toEqual({ label: 'Por pagar', tone: 'pending' })
    expect(invoiceStatus({ ...base, credited: '30.00', balance: '70.00', dueDate: '2026-12-01' }, today).label).toBe('Vencida')
    // Pago + crédito que saldan la factura: «Pagada».
    expect(invoiceStatus({ ...base, paid: '0.01', credited: '99.99', balance: '0.00' }, today).label).toBe('Pagada')
    expect(invoiceStatus({ ...base, paid: '20.00', credited: '30.00', balance: '50.00' }, today).label).toBe('Abono parcial')
  })

  it('un vencimiento no oculta los abonos en el detalle', () => {
    const invoice = { status: 'POSTED', dueDate: '2026-12-01', balance: '3024.00', paid: '4976.00', credited: '0.00', total: '8000.00' }
    expect(paymentStatus(invoice)).toEqual({ label: 'Abono parcial', tone: 'progress' })
    expect(dueInfo(invoice, '2026-12-18').tone).toBe('overdue')
    expect(invoiceStatus(invoice, '2026-12-18').label).toBe('Vencida')
    expect(paymentProgress(invoice)).toBe(62.2)
    expect(paymentProgress({ ...invoice, paid: '0.00' })).toBe(0)
    expect(paymentProgress({ ...invoice, paid: '8000.00' })).toBe(100)
    expect(paymentProgress({ ...invoice, paid: '7999.99' })).toBe(99.9)
    expect(paymentProgress({ paid: '2.00', total: '3.00' })).toBe(66.7)
    expect(paymentProgress({ ...invoice, total: '0.00' })).toBeNull()
    expect(paymentProgress({ ...invoice, total: 'invalido' })).toBeNull()
  })
})
