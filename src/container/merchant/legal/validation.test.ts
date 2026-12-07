import {
 buildRegisterInput, formatAddress, MERCHANT_STEPS, type MerchantForm,validateMerchantStep 
} from './validation'

const legal: MerchantForm = {
  personType: 'NATURAL', documentType: 'CC', documentNumber: '1020304050',
  businessName: 'Pedro Pérez', taxRegime: 'NO_RESPONSABLE_IVA'
}

describe('validateMerchantStep', () => {
  it('valida datos iniciales', () => {
    expect(Object.keys(validateMerchantStep(MERCHANT_STEPS.BASIC, {}))).toEqual(['storeOwner', 'storeName', 'uPhoNum'])
    expect(validateMerchantStep(MERCHANT_STEPS.BASIC, { storeOwner: 'Ana', storeName: 'La 10', uPhoNum: '+57 300 123 4567' })).toEqual({})
  })

  it('exige NIT y representante a persona jurídica', () => {
    const errors = validateMerchantStep(MERCHANT_STEPS.LEGAL, { ...legal, personType: 'JURIDICA' })
    expect(errors.documentType).toBeDefined()
    expect(errors.legalRepresentative).toBeDefined()
    expect(validateMerchantStep(MERCHANT_STEPS.LEGAL, legal)).toEqual({})
  })

  it('exige categoría y actividad principal, máx 3 secundarias', () => {
    expect(Object.keys(validateMerchantStep(MERCHANT_STEPS.ACTIVITY, {}))).toEqual(['catStore', 'primaryActivity'])
    expect(validateMerchantStep(MERCHANT_STEPS.ACTIVITY, {
      catStore: 'c1', primaryActivity: '5611', secondaryActivities: ['1', '2', '3', '4']
    }).secondaryActivities).toBeDefined()
  })

  it('exige ubicación completa y aceptaciones', () => {
    expect(Object.keys(validateMerchantStep(MERCHANT_STEPS.LOCATION, {}, {})).length).toBe(7)
    expect(Object.keys(validateMerchantStep(MERCHANT_STEPS.CONFIRM, { acceptTerms: true }))).toEqual(['acceptPrivacy', 'acceptFundsOrigin'])
  })
})

describe('buildRegisterInput', () => {
  it('arma dirección e input legal', () => {
    const form: MerchantForm = { ...legal, documentNumber: '1.020.304.050', viaPrincipal: '10', secVia: '5-20', uLocation: 'Local 2', primaryActivity: '5611', secondaryActivities: ['4711'], acceptTerms: true, acceptPrivacy: true, acceptFundsOrigin: true }
    expect(formatAddress('Calle', form)).toBe('Calle 10 # 5-20, Local 2')
    const input = buildRegisterInput({ form, location: { countryId: 'co' }, roadName: 'Calle', email: 'a@b.co' })
    expect(input.legal).toMatchObject({ documentNumber: '1020304050', primaryActivity: '5611', secondaryActivities: ['4711'], legalRepresentative: null })
    expect(input.addressStore).toBe('Calle 10 # 5-20, Local 2')
  })
})

describe('ONB-14: persona jurídica no responsable de IVA', () => {
  it('el paso legal la rechaza y no la ofrece como opción', () => {
    const { taxRegimesFor } = jest.requireActual('./constants')
    const form = { personType: 'JURIDICA', taxRegime: 'NO_RESPONSABLE_IVA' } as MerchantForm
    const messages = Object.values(MERCHANT_STEPS).map(step => validateMerchantStep(step as never, form).taxRegime)
    expect(messages).toContain('Una persona jurídica no puede ser no responsable de IVA')
    expect(taxRegimesFor('JURIDICA').map((r: { id: string }) => r.id)).not.toContain('NO_RESPONSABLE_IVA')
    expect(taxRegimesFor('NATURAL').map((r: { id: string }) => r.id)).toContain('NO_RESPONSABLE_IVA')
  })
})

describe('alta: responsabilidades fiscales declaradas (C1/C2)', () => {
  const { buildRegisterInput, declaredResponsibilities, validateMerchantStep: validate, MERCHANT_STEPS: STEPS } = jest.requireActual('./validation')

  it('la de IVA solo se envía en Régimen Simple; sin elegir va sin declarar', () => {
    expect(declaredResponsibilities({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'true' })).toEqual({ vatResponsible: false, incResponsible: true })
    expect(declaredResponsibilities({ taxRegime: 'RESPONSABLE_IVA', vatResponsible: 'false' })).toEqual({ vatResponsible: null, incResponsible: null })
    expect(declaredResponsibilities({ taxRegime: 'REGIMEN_SIMPLE' })).toEqual({ vatResponsible: null, incResponsible: null })
  })

  it('viajan dentro de `legal` en la entrada de registro', () => {
    const input = buildRegisterInput({ form: { personType: 'NATURAL', documentType: 'CC', documentNumber: '1020304050', taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'false' }, location: {} })
    expect(input.legal).toMatchObject({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: false, incResponsible: false })
  })

  it('persona jurídica no puede declararse no responsable del impuesto al consumo', () => {
    const errors = validate(STEPS.LEGAL, { personType: 'JURIDICA', taxRegime: 'RESPONSABLE_IVA', incResponsible: 'false' })
    expect(errors.incResponsible).toBe('Una persona jurídica siempre es responsable del impuesto al consumo')
    expect(validate(STEPS.LEGAL, { personType: 'NATURAL', taxRegime: 'REGIMEN_SIMPLE', incResponsible: 'false' }).incResponsible).toBeUndefined()
  })
})
