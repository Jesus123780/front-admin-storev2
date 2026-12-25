import type { ReceivedFiscalDocument } from 'npm-pkg-hook'

import {
 compareWithXml, headerFromXml, needsXmlConfirmation, xmlProblem 
} from './received-xml'

const TODAY = '2026-12-25'
const document_ = (change: Partial<ReceivedFiscalDocument> = {}): ReceivedFiscalDocument => ({
  kind: 'INVOICE', typeCode: '01', number: 'FE1024', prefix: 'FE', code: 'a'.repeat(96), issueDate: '2026-12-20', dueDate: '2027-01-19', currency: 'COP',
  supplier: { documentNumber: '900373076', name: 'Granos SAS' }, customer: { documentNumber: '1020304050', name: 'Ana' },
  lines: [], subtotal: '100.00', taxTotal: '19.00', total: '119.00', declaredValidated: true, warnings: [], ...change
})

describe('factura leída del XML', () => {
  it('separa el prefijo del número, también si el archivo no lo declara', () => {
    expect(headerFromXml(document_())).toEqual({ docKind: 'ELECTRONIC_INVOICE', docPrefix: 'FE', docNumber: '1024', cufe: 'a'.repeat(96), issueDate: '2026-12-20', dueDate: '2027-01-19' })
    expect(headerFromXml(document_({ prefix: null }))).toMatchObject({ docPrefix: 'FE', docNumber: '1024' })
    expect(headerFromXml(document_({ prefix: null, number: '1024' }))).toMatchObject({ docPrefix: '', docNumber: '1024' })
    expect(headerFromXml(document_({ prefix: 'OTRO', number: 'A1-77' }))).toMatchObject({ docPrefix: '', docNumber: 'A1-77' })
  })
  it('el tipo sale del código DIAN: un tiquete a consumidor final no soporta IVA descontable', () => {
    expect(headerFromXml(document_({ typeCode: '20' })).docKind).toBe('EQUIVALENT_DOCUMENT')
    expect(headerFromXml(document_({ typeCode: '20', customer: { documentNumber: '222222222222', name: 'Consumidor Final' } })).docKind).toBe('POS_TICKET')
    expect(headerFromXml(document_({ typeCode: '05' })).docKind).toBe('SUPPORT_DOCUMENT')
    expect(headerFromXml(document_({ typeCode: null, customer: { documentNumber: '', name: '' } })).docKind).toBe('POS_TICKET')
  })
  it('descarta un vencimiento anterior a la emisión', () => {
    expect(headerFromXml(document_({ dueDate: '2026-12-01' })).dueDate).toBe('')
  })
  it('solo acepta facturas en pesos del proveedor elegido', () => {
    expect(xmlProblem(document_(), '900.373.076-4', TODAY)).toBeNull()
    expect(xmlProblem(document_(), '800123456', TODAY)).toMatch(/Granos SAS.*no coincide/)
    expect(xmlProblem(document_(), null, TODAY)).toMatch(/no coincide/)
    expect(xmlProblem(document_({ supplier: { documentNumber: '', name: '' } }), '', TODAY)).toMatch(/no coincide/)
    expect(xmlProblem(document_({ kind: 'CREDIT_NOTE' }), '900373076', TODAY)).toMatch(/es una nota/)
    expect(xmlProblem(document_({ currency: 'USD' }), '900373076', TODAY)).toMatch(/USD/)
    expect(xmlProblem(document_({ issueDate: '2026-12-31' }), '900373076', TODAY)).toMatch(/fecha futura/)
  })
  it('compara cada dato con el XML y los importes al centavo', () => {
    const header = headerFromXml(document_())
    const totals = { tax: '19.00', total: '119.00' }
    const labels = (change: Partial<ReceivedFiscalDocument>, own = header, values: typeof totals | null = totals) => compareWithXml(document_(change), own, values).differences.map(item => item.label)
    expect(compareWithXml(document_({ total: '119.000000', taxTotal: '19' }), header, totals)).toEqual({ differences: [], rounding: [], notCompared: [] })
    expect(labels({ total: '120.01' })).toEqual(['Total'])
    expect(labels({ taxTotal: '17.99' })).toEqual(['Impuestos'])
    // Con números de coma flotante estos dos importes serían iguales.
    expect(labels({ total: '90071992547409931.01' }, header, { ...totals, total: '90071992547409932.02' })).toEqual(['Total'])
    expect(labels({}, { ...header, docNumber: '1025', issueDate: '2026-12-21', cufe: '' })).toEqual(['Número', 'Fecha de emisión', 'CUFE / CUDE'])
    expect(labels({}, { ...header, docPrefix: '', docNumber: 'fe1024', cufe: 'A'.repeat(96) })).toEqual([])
  })
  it('hasta un peso es redondeo: se informa sin exigir confirmar', () => {
    const check = compareWithXml(document_({ total: '120.00', taxTotal: '18.99' }), headerFromXml(document_()), { tax: '19.00', total: '119.00' })
    expect(check.differences).toEqual([])
    expect(check.rounding.map(item => item.label)).toEqual(['Impuestos', 'Total'])
    expect(needsXmlConfirmation(check)).toBe(false)
  })
  it('sin el cálculo del servidor dice qué quedó sin comparar', () => {
    expect(compareWithXml(document_(), headerFromXml(document_()), null)).toEqual({ differences: [], rounding: [], notCompared: ['impuesto', 'total'] })
  })
})
