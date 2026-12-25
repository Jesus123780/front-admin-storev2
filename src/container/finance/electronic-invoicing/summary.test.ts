import type { FiscalPeriodTotal } from 'npm-pkg-hook'

import { addMoney, periodView } from './summary'

const total = (change: Partial<FiscalPeriodTotal>): FiscalPeriodTotal => ({ docType: 'POS', environment: 'PRODUCTION', status: 'ACCEPTED', documents: 1, payable: '100.10', taxes: '0.20', ...change })

describe('resumen por período', () => {
  it('suma exacto, sin coma flotante', () => {
    expect(addMoney(['0.10', '0.20'])).toBe('0.30')
    expect(addMoney(['9007199254740993.01', '0.01'])).toBe('9007199254740993.02')
    expect(addMoney(['5', '-5.05'])).toBe('-0.05')
    expect(() => addMoney(['1e3'])).toThrow('Importe no válido')
  })
  it('no mezcla ambientes ni suma rechazados con validados', () => {
    const view = periodView([total({}), total({ status: 'REJECTED' }), total({ status: 'READY' }), total({ status: 'UNCERTAIN' }), total({ environment: 'TEST', payable: '999.00' })], 'PRODUCTION')
    expect(view.accepted).toEqual([{ docType: 'POS', documents: 1, payable: '100.10', taxes: '0.20' }])
    expect(view.waiting).toEqual([{ docType: 'POS', documents: 2, payable: '200.20', taxes: '0.40' }])
    expect(view.rejected[0].documents).toBe(1)
  })
})
