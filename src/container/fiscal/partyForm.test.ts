import {
 cleanDocumentNumber, embeddedDigitWarning, EMPTY_PARTY, pastedDigitError, settledDocumentNumber, toggleResponsibility, toParty, typedDocumentNumber, validateParty, valuesFromParty 
} from './partyForm'

const issuer = { ...EMPTY_PARTY, person: 'JURIDICA' as const, documentCode: '31', documentNumber: '900373076', legalName: 'Comercio SAS', municipalityCode: '11001', addressLine: 'Calle 1' }
const customer = { ...EMPTY_PARTY, documentNumber: '1020304050', legalName: 'Ana Ruiz', email: 'ana@example.com' }

describe('datos fiscales', () => {
  it('acepta un emisor y un cliente completos', () => {
    expect(validateParty(issuer, 'ISSUER')).toEqual({})
    expect(validateParty(customer, 'CUSTOMER')).toEqual({})
  })
  it('el comercio exige NIT y dirección; el cliente, correo', () => {
    expect(Object.keys(validateParty({ ...issuer, documentCode: '13', municipalityCode: '', addressLine: '' }, 'ISSUER')).sort()).toEqual(['addressLine', 'documentCode', 'municipalityCode'])
    expect(validateParty({ ...customer, email: '' }, 'CUSTOMER')).toHaveProperty('email')
    expect(validateParty({ ...issuer, email: '' }, 'ISSUER')).toEqual({})
  })
  it('una dirección a medias no se envía', () => {
    expect(validateParty({ ...customer, addressLine: 'Calle 1' }, 'CUSTOMER')).toHaveProperty('municipalityCode')
    expect(validateParty({ ...customer, municipalityCode: '05001' }, 'CUSTOMER')).toHaveProperty('addressLine')
  })
  it('valida NIT, CIIU, teléfono y código postal como el servidor', () => {
    const errors = validateParty({ ...issuer, documentNumber: '9003', economicActivity: '47', phone: 'abc', postalCode: '1' }, 'ISSUER')
    expect(Object.keys(errors).sort()).toEqual(['documentNumber', 'economicActivity', 'phone', 'postalCode'])
    expect(validateParty({ ...issuer, economicActivity: '4711;5611' }, 'ISSUER')).toEqual({})
  })
  it('separa el dígito de verificación pegado y avisa si no corresponde', () => {
    expect(cleanDocumentNumber('900.373.076-4', '31')).toBe('900373076')
    expect(cleanDocumentNumber('ab-12', '41')).toBe('AB12')
    expect(pastedDigitError('900373076-4')).toBeNull()
    expect(pastedDigitError('900373076-1')).toMatch(/debería ser 4/)
  })
  it('tecleado carácter por carácter el guion se conserva: nunca se guarda un NIT ajeno', () => {
    const type = (text: string) => [...text].reduce((draft, key) => typedDocumentNumber(draft + key, '31'), '')
    expect(type('900.373.076-4')).toBe('900373076-4')
    expect(settledDocumentNumber('900373076-4', '31')).toBe('900373076')
    expect(toParty({ ...issuer, documentNumber: '900373076-4' }, null).documentNumber).toBe('900373076')
    expect(validateParty({ ...issuer, documentNumber: '900373076-4' }, 'ISSUER')).toEqual({})
  })
  it('un dígito que no cuadra o un guion mal puesto se conservan e impiden guardar', () => {
    for (const draft of ['900373076-1', '900373076-45', '900-373-076']) {
      expect(settledDocumentNumber(draft, '31')).toBe(draft)
      expect(validateParty({ ...issuer, documentNumber: draft }, 'ISSUER')).toHaveProperty('documentNumber')
    }
  })
  it('avisa si el dígito parece incluido, sin corregirlo', () => {
    expect(embeddedDigitWarning('9003730764')).toMatch(/900373076-4/)
    expect(embeddedDigitWarning('9003730761')).toBeNull()
    expect(embeddedDigitWarning('900373076')).toBeNull()
    expect(validateParty({ ...issuer, documentNumber: '9003730764' }, 'ISSUER')).toEqual({})
  })
  it('«No aplica» excluye las demás responsabilidades y vuelve si no queda ninguna', () => {
    expect(toggleResponsibility(['R-99-PN'], 'O-13')).toEqual(['O-13'])
    expect(toggleResponsibility(['O-13', 'O-15'], 'R-99-PN')).toEqual(['R-99-PN'])
    expect(toggleResponsibility(['O-13'], 'O-13')).toEqual(['R-99-PN'])
  })
  it('ida y vuelta sin perder datos', () => {
    const party = toParty(issuer, { code: '11001', name: 'Bogotá, D.C.', department: 'Bogotá' })
    expect(party.address).toMatchObject({ municipalityCode: '11001', municipality: 'Bogotá, D.C.', line: 'Calle 1' })
    expect(valuesFromParty(party)).toEqual(issuer)
    expect(toParty(customer, null).address).toBeNull()
  })
})
