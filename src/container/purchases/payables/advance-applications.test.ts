import { advanceApplications } from './advance-applications'

describe('Distribución exacta de anticipos', () => {
  const invoices = [{ id: 'a', balance: '0.30' }, { id: 'b', balance: '1.00' }]
  it('permite la suma exacta de centavos', () => {
    expect(advanceApplications({ a: '0.10', b: '0.20' }, invoices, '0.30')).toEqual([{ invoiceId: 'a', amount: '0.10' }, { invoiceId: 'b', amount: '0.20' }])
  })
  it.each<Record<string, string>>([{ a: '0.31' }, { a: '-1' }, { a: '0.001' }, { missing: '1' }, { a: '0.20', b: '0.20' }])('rechaza exceso, valor inválido o factura ajena: %o', values => {
    expect(advanceApplications(values, invoices, '0.30')).toBeNull()
  })
})
