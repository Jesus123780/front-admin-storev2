import { receiptPrintPlan } from './print-plan'

describe('preferencia temporal de impresión', () => {
  it.each([
    [true, null, true],
    [false, null, false],
    [true, false, false],
    [false, true, true],
    [null, null, false],
    [null, true, true]
  ] as const)('usa el ajuste %s y la elección %s para decidir %s', (storeDefault, override, automatic) => {
    expect(receiptPrintPlan(storeDefault, override, 2)).toEqual({ storeDefault, automatic, copies: 2 })
  })
})
