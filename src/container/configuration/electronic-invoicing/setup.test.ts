import type { FiscalRange } from 'npm-pkg-hook'

import {
 credentialCommands, EMPTY_RANGE, rangeInput, reconcileError, sectionOfCheck, validateRange, validateSoftware 
} from './setup'

const range = { id: 'r-1', docType: 'INVOICE', environment: 'TEST', prefix: 'SETP', fromNumber: '1', toNumber: '100', nextNumber: '8', active: true } as FiscalRange
const authorized = { docType: 'INVOICE' as const, resolution: '18760000001', prefix: 'SETP', fromNumber: '990000000', toNumber: '995000000', validFrom: '2026-01-01', validTo: '2027-01-01' }

describe('configuración fiscal', () => {
  it('cada requisito del servidor lleva a una sección', () => {
    for (const code of ['VAULT', 'ISSUER', 'SOFTWARE', 'PIN', 'CERTIFICATE', 'RANGE', 'INVOICE_RANGE', 'TECHNICAL_KEY', 'NOTES_RANGE', 'ENVIRONMENT']) {expect(sectionOfCheck(code)).not.toBeNull()}
  })
  it('un rango autorizado exige resolución, orden y vigencia', () => {
    expect(validateRange(authorized)).toEqual({})
    expect(Object.keys(validateRange({ ...authorized, resolution: '1', toNumber: '5', validTo: '2025-01-01' })).sort()).toEqual(['resolution', 'toNumber', 'validTo'])
    expect(Object.keys(validateRange(EMPTY_RANGE)).sort()).toEqual(['fromNumber', 'resolution', 'toNumber', 'validFrom', 'validTo'])
  })
  it('las notas solo piden prefijo y primer número', () => {
    const notes = { ...EMPTY_RANGE, docType: 'CREDIT_NOTE' as const, fromNumber: '1' }
    expect(validateRange(notes)).toHaveProperty('prefix')
    expect(validateRange({ ...notes, prefix: 'NC' })).toEqual({})
    expect(rangeInput({ ...notes, prefix: 'NC', resolution: '123' }, '2026-12-25')).toMatchObject({ resolution: '', validFrom: '2026-12-25', fromNumber: '1' })
  })
  it('conciliar solo avanza y sin salir del rango', () => {
    expect(reconcileError(range, '7')).toMatch(/no retrocede/)
    expect(reconcileError(range, '102')).toMatch(/termina en 100/)
    expect(reconcileError(range, '9')).toBeNull()
  })
  it('el software exige sus cuatro datos; el set de pruebas es opcional', () => {
    const values = { softwareId: 'a', softwareName: 'b', manufacturerId: '900373076', manufacturerName: 'c', testSetId: '' }
    expect(validateSoftware(values)).toEqual({})
    expect(validateSoftware({ ...values, manufacturerId: '900373076-4' })).toHaveProperty('manufacturerId')
  })
  it('las órdenes de credenciales nunca llevan el valor secreto', () => {
    const commands = credentialCommands('store-1', [range, { ...range, id: 'r-2', environment: 'PRODUCTION' }, { ...range, id: 'r-3', docType: 'POS' }], 'TEST')
    expect(commands.map(item => item.command)).toEqual([
      'npm run fiscal:credentials -- certificate store-1 clave.pem cadena.pem', 'npm run fiscal:credentials -- pin store-1', 'npm run fiscal:credentials -- technical-key store-1 r-1'
    ])
  })
})
