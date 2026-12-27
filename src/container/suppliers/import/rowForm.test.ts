import type { SupplierImportRow } from 'npm-pkg-hook'

import {
 changedCells, fieldsToFix, rowErrors, valueOf 
} from './rowForm'

jest.mock('npm-pkg-hook', () => ({ THIRD_PARTY_DOC_TYPES: ['NIT', 'CC', 'NIT_EXT'].map(value => ({ value, label: value })) }))

const rowOf = (cells: Record<string, string> = {}, values: Partial<SupplierImportRow> = {}) => ({
  id: 'r1', rowNumber: 2, kind: 'NEW', state: 'READY', action: 'CREATE', document: null, personKind: null, match: null, changes: [], issues: [], municipalityLabel: null, municipalityPending: null, municipalityOptions: [], thirdPartyId: null, error: null,
  ...values, cells
}) as unknown as SupplierImportRow
const issue = (field: string, code = 'E', level = 'ERROR') => ({ level, code, field, message: `mal ${field}` }) as SupplierImportRow['issues'][number]

describe('changedCells', () => {
  const guessed = rowOf({ docNumber: '1047214581', name: 'Ana' }, { document: 'CC 1047214581', personKind: 'NATURAL' })
  it('una elección a mano se envía aunque coincida con lo deducido; sin tocarla, no', () => {
    expect(changedCells(guessed, {})).toEqual([])
    expect(changedCells(guessed, { kind: 'Natural' })).toEqual([{ field: 'kind', value: 'Natural' }])
    expect(changedCells(rowOf({ kind: 'persona natural' }, { personKind: 'NATURAL' }), { kind: 'Natural' })).toEqual([])
    expect(changedCells(guessed, { vatResponsible: '' })).toEqual([])
  })
  it('con otro documento muestra lo que deducirá el servidor, sin enviarlo como si se hubiera elegido', () => {
    const shown = (draft: Parameters<typeof valueOf>[1]) => [valueOf(guessed, draft, 'docType'), valueOf(guessed, draft, 'kind')]
    expect(shown({})).toEqual(['CC', 'Natural'])
    expect(shown({ docNumber: '900.373.115-3' })).toEqual(['NIT', 'Jurídica'])
    expect(shown({ docNumber: '12' })[0]).toBe('')
    expect(shown({ docNumber: '1047214582' })).toEqual(['CC', 'Natural'])
    expect(shown({ docType: 'NIT' })).toEqual(['NIT', 'Natural'])
    expect(shown({ docType: 'NIT_EXT' })).toEqual(['NIT_EXT', 'Jurídica'])
    expect(shown({ docNumber: '900373115', kind: 'Natural' })).toEqual(['NIT', 'Natural'])
    expect(changedCells(guessed, { docNumber: '900373115' })).toEqual([{ field: 'docNumber', value: '900373115' }])
    expect(changedCells(guessed, { docType: 'NIT' })).toEqual([{ field: 'docType', value: 'NIT' }])
  })
  it('un tipo de documento que el servidor no entendió se puede corregir eligiendo el mismo que dedujo', () => {
    const row = rowOf({ docType: 'Nit empresa', docNumber: '900373115-3' }, { document: 'NIT 900373115-3', issues: [issue('docType', 'DOC_TYPE_INVALID')] })
    expect(valueOf(row, {}, 'docType')).toBe('')
    expect(changedCells(row, { docType: 'NIT' })).toEqual([{ field: 'docType', value: 'NIT' }])
  })
  it('no inventa: una celda con texto no reconocido o sin nada a la vista no se envía', () => {
    expect(changedCells(rowOf({ docType: 'xyz', docNumber: '1', kind: 'otro' }), { docNumber: '2' })).toEqual([{ field: 'docNumber', value: '2' }])
    expect(changedCells(rowOf({ docNumber: '1' }), { docNumber: '2' })).toEqual([{ field: 'docNumber', value: '2' }])
  })
})

describe('rowErrors', () => {
  const nit = rowOf({ docType: 'NIT', docNumber: '1', name: 'Uno', kind: 'Jurídica' })
  it('acepta lo que acepta el servidor: NIT con guion, «30 días» y «Contado»', () => {
    expect(rowErrors(nit, { docNumber: '900373115-3' }).local).toEqual({})
    expect(rowErrors(nit, { paymentTermDays: '30 días' }).local).toEqual({})
    expect(rowErrors(nit, { paymentTermDays: 'Contado' }).local).toEqual({})
    expect(rowErrors(nit, { paymentTermDays: 'mucho' }).local).toHaveProperty('paymentTermDays')
  })
  it('el NIT de una persona con guion se reconoce como NIT, igual que en el servidor', () => {
    const row = rowOf({ docNumber: '1', name: 'Ana' })
    const draft = { docNumber: '1018456789-3' }
    expect([valueOf(row, draft, 'docType'), valueOf(row, draft, 'kind')]).toEqual(['NIT', 'Natural'])
    expect(rowErrors(row, draft).local).toEqual({})
  })
  it('separa el dígito pegado al NIT solo si es el suyo', () => {
    const row = rowOf({ docType: 'NIT', docNumber: '1', dv: '3', name: 'Uno' })
    expect(rowErrors(row, { docNumber: '9003731153' }).local).toEqual({})
    expect(rowErrors(row, { docNumber: '9003731154' }).local).not.toEqual({})
  })
  it('un nombre vacío solo es error si el proveedor no existe aún', () => {
    expect(rowErrors(nit, { name: '' }).local).toHaveProperty('name')
    expect(rowErrors({ ...nit, match: { id: 't1', name: 'Uno' } }, { name: '' }).local).toEqual({})
  })
  it('al pasar a cédula solo choca la persona jurídica que dice el archivo, no la deducida', () => {
    const company = { document: 'NIT 900373115-3', personKind: 'JURIDICA' } as const
    expect(rowErrors(rowOf({ docNumber: '900373115', name: 'Uno' }, company), { docType: 'CC' }).local).toEqual({})
    expect(rowErrors(rowOf({ docNumber: '900373115', name: 'Uno', kind: 'empresa' }, company), { docType: 'CC' }).local).toHaveProperty('kind')
  })
  it('el conflicto del régimen SIMPLE deja de mostrarse al cambiar el otro dato', () => {
    const row = rowOf({ simpleRegime: 'Sí', largeTaxpayer: 'Sí' }, { issues: [issue('simpleRegime')] })
    expect(rowErrors(row, {}).all).toHaveProperty('simpleRegime')
    expect(rowErrors(row, { largeTaxpayer: 'No' }).all).toEqual({})
  })
})

it('fieldsToFix abre el municipio dudoso y los dos datos del régimen SIMPLE', () => {
  expect(fieldsToFix(rowOf({}, { issues: [issue('municipality', 'MUNICIPALITY_PENDING', 'WARNING'), issue('vatResponsible', 'VAT_UNKNOWN', 'WARNING')] }))).toEqual(['municipality'])
  expect(fieldsToFix(rowOf({}, { issues: [issue('simpleRegime')] }))).toEqual(['simpleRegime', 'largeTaxpayer'])
})
