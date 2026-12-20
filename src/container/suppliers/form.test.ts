import {
  EMPTY_SUPPLIER, previewNitDv, splitNit, type SupplierFormValues, toInput, withKind
} from './form'
import {
  contactSummary, isPresetTerm, taxSummary, termLabel, termsSummary
} from './sections'
import {
  DUPLICATE_HELP, fieldOfServerError, firstErrorField, validateSupplier
} from './validation'

const base = (patch: Partial<SupplierFormValues> = {}): SupplierFormValues => ({ ...EMPTY_SUPPLIER, docNumber: '900123456', name: 'Huerta del Valle', ...patch })

describe('reglas de identificación', () => {
  it('jurídica solo admite NIT o NIT extranjero; al pasar a natural sin número sugiere cédula', () => {
    expect(withKind(EMPTY_SUPPLIER, 'NATURAL')).toMatchObject({ kind: 'NATURAL', docType: 'CC' })
    expect(withKind(base(), 'NATURAL')).toMatchObject({ kind: 'NATURAL', docType: 'NIT', docNumber: '900123456' })
    expect(withKind({ ...EMPTY_SUPPLIER, kind: 'NATURAL', docType: 'CC', docNumber: '1088' }, 'JURIDICA')).toMatchObject({ kind: 'JURIDICA', docType: 'NIT', docNumber: '1088' })
    expect(validateSupplier(base({ kind: 'JURIDICA', docType: 'CC' })).docType).toBe('Una persona jurídica se identifica con NIT.')
  })

  it('separa el dígito de un NIT pegado con guion', () => {
    expect(splitNit('900.123.456-8')).toEqual({ docNumber: '900123456', dv: '8' })
    expect(splitNit('900 123 456')).toEqual({ docNumber: '900123456', dv: null })
  })

  it('valida el DV contra el cálculo DIAN y solo lo envía con NIT', () => {
    const dv = previewNitDv('900123456')
    const wrong = String((Number(dv) + 1) % 10)
    expect(validateSupplier(base({ dv })).dv).toBeUndefined()
    expect(validateSupplier(base({ dv: wrong })).dv).toBe(`No corresponde a este NIT: debería ser ${dv}.`)
    expect(toInput(base({ dv })).dv).toBe(dv)
    expect(toInput(base({ kind: 'NATURAL', docType: 'CC', dv: '3' })).dv).toBeNull()
  })

  it('replica los límites del backend', () => {
    expect(validateSupplier(base({ docNumber: '' })).docNumber).toMatch(/Escribe el número/)
    expect(validateSupplier(base({ docNumber: '12' })).docNumber).toMatch(/entre 3 y 15/)
    expect(validateSupplier(base({ docType: 'NIT_EXT', docNumber: 'AB-123' })).docNumber).toBeUndefined()
    expect(validateSupplier(base({ name: 'A' })).name).toBe('Escribe la razón social (mínimo 2 caracteres).')
    expect(validateSupplier(base({ kind: 'NATURAL', docType: 'CC', name: '' })).name).toBe('Escribe el nombre completo (mínimo 2 caracteres).')
    expect(validateSupplier(base({ email: 'ventas@' })).email).toBeDefined()
    expect(validateSupplier(base({ phone: '12' })).phone).toBeDefined()
    expect(validateSupplier(base({ phone: '+57 (606) 333-4455' })).phone).toBeUndefined()
    expect(validateSupplier(base({ municipalityCode: '66.001' })).municipalityCode).toBe('Elige el municipio de la lista.')
    expect(validateSupplier(base({ paymentTermDays: '366' })).paymentTermDays).toBeDefined()
    expect(validateSupplier(base({ paymentTermDays: '0' })).paymentTermDays).toBeUndefined()
    expect(validateSupplier(base({ notes: 'x'.repeat(501) })).notes).toBe('Notas: máximo 500 caracteres.')
    expect(validateSupplier(base())).toEqual({})
  })

  it('un cambio tributario al editar exige fecha y motivo', () => {
    expect(validateSupplier(base(), { validFrom: '', reason: ' ' })).toMatchObject({ validFrom: expect.any(String), reason: expect.any(String) })
    expect(validateSupplier(base(), { validFrom: '2026-12-13', reason: 'Actualizó RUT' })).toEqual({})
  })

  it('respeta la última vigencia programada y el límite del motivo', () => {
    const changes = { validFrom: '2026-12-13', reason: 'Actualizó RUT' }
    expect(validateSupplier(base(), changes, '2026-12-13').validFrom).toMatch(/posterior/)
    expect(validateSupplier(base(), changes, '2027-01-01').validFrom).toMatch(/posterior/)
    expect(validateSupplier(base(), changes, '2026-12-12')).toEqual({})
    expect(validateSupplier(base(), { ...changes, reason: 'x'.repeat(301) }).reason).toMatch(/300 caracteres/)
  })

  it('ordena los errores como aparecen en pantalla', () => {
    expect(firstErrorField({ email: 'x', name: 'y' })).toBe('name')
    expect(firstErrorField({})).toBeNull()
  })
})

describe('errores del backend', () => {
  it('ubica cada código en su campo', () => {
    expect(fieldOfServerError('THIRD_PARTY_DUPLICATE', 'Ya existe')).toBe('docNumber')
    expect(fieldOfServerError('THIRD_PARTY_DV_INVALID', 'x')).toBe('dv')
    expect(fieldOfServerError('THIRD_PARTY_MUNICIPALITY_INVALID', 'x')).toBe('municipalityCode')
    expect(fieldOfServerError('THIRD_PARTY_FIELD_TOO_LONG', 'Correo: máximo 160 caracteres')).toBe('email')
    expect(fieldOfServerError('THIRD_PARTY_FIELD_TOO_LONG', 'Otro: máximo')).toBeNull()
    expect(fieldOfServerError('FORBIDDEN', 'Sin permiso')).toBeNull()
    expect(fieldOfServerError(null, 'x')).toBeNull()
    expect(DUPLICATE_HELP).toMatch(/Archivados/)
  })
})

describe('resúmenes de secciones', () => {
  it('cuenta datos de contacto y nombra el municipio', () => {
    expect(contactSummary(base())).toBe('Sin datos')
    expect(contactSummary(base({ phone: '300', email: 'a@b.co', municipalityCode: '66001' }), 'Pereira')).toBe('3 datos · Pereira')
    expect(contactSummary(base({ phone: '300' }))).toBe('1 dato')
  })

  it('describe el plazo: 0 es contado', () => {
    expect(termLabel('0')).toBe('Contado')
    expect(termLabel('1')).toBe('1 día')
    expect(termsSummary(base({ paymentTermDays: '30', notes: 'Entrega lunes' }))).toBe('30 días · con notas')
    expect(isPresetTerm('45')).toBe(true)
    expect(isPresetTerm('90')).toBe(false)
  })

  it('cuenta responsabilidades marcadas', () => {
    expect(taxSummary(base())).toBe('Sin marcar')
    expect(taxSummary(base({ vatResponsible: true, invoicingObligation: true }))).toBe('2 marcadas')
  })
})
