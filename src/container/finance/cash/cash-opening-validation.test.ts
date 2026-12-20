import {
 type OpeningDraft, openingReferenceRequired, validateCashOpening 
} from './cash-opening-validation'

const draft = (patch: Partial<OpeningDraft> = {}): OpeningDraft => ({
  registerId: 'r1',
  minimumFloatMinor: '0',
  countedMinor: '0',
  methods: [{ payId: 'cash', state: 'active', financialKind: 'CASH' }] as OpeningDraft['methods'],
  selectedPaymentMethodIds: ['cash'],
  source: 'TREASURY',
  previousSessionId: null,
  previousRetainedMinor: null,
  reference: '',
  notes: '',
  catalogReady: true,
  previousReady: true,
  ...patch
})

describe('apertura de caja: referencia del fondo', () => {
  it('con base 0 desde tesorería no exige referencia (no entra dinero)', () => {
    expect(validateCashOpening(draft())).toBeNull()
    expect(openingReferenceRequired('TREASURY', '0')).toBe(false)
  })

  it('con dinero desde tesorería u otro origen documentado sigue exigiendo referencia', () => {
    expect(validateCashOpening(draft({ countedMinor: '5000000' }))).toMatchObject({ step: 2, field: 'reference' })
    expect(validateCashOpening(draft({ countedMinor: '1', source: 'OTHER_DOCUMENTED' }))).toMatchObject({ field: 'reference' })
    expect(openingReferenceRequired('OTHER_DOCUMENTED', '5000000')).toBe(true)
    expect(validateCashOpening(draft({ countedMinor: '5000000', reference: 'Recibo 0045' }))).toBeNull()
  })

  it('fondo del turno anterior no usa referencia', () => {
    expect(openingReferenceRequired('PREVIOUS_SESSION', '5000000')).toBe(false)
  })
})
