import { moneyGroup } from '../invoice-format'
import {
  type DraftRow, emptyHeader, firstProblemField, headerErrors, lineBaseMinor, lineIssueMessage, missingTaxText, rowErrors, stepStates, VAT_CHARGING_CODES, vatResponsibleAt
} from './invoice-draft'

const row = (patch: Partial<DraftRow> = {}): DraftRow => ({
  key: 'line-1', receiptLineId: 'line-1', receiptNumber: 1, label: 'Arroz', reference: null, pending: 5, receivedCost: '100', include: true, qty: 2, unitPrice: '100', taxCode: '', taxAmount: '', destination: 'TAXED', ...patch
})
const today = '2026-12-18'

describe('borrador de factura', () => {
  it('el encabezado replica los límites del backend', () => {
    expect(headerErrors({ ...emptyHeader(), docNumber: 'F-1', issueDate: '2026-12-01' }, today)).toEqual({})
    const errors = headerErrors({ ...emptyHeader(), docPrefix: 'FE-1', docNumber: 'F 1', cufe: 'corto', issueDate: '2026-12-19', dueDate: '2026-12-01' }, today)
    expect(Object.keys(errors).sort()).toEqual(['cufe', 'docNumber', 'docPrefix', 'dueDate', 'issueDate'])
    expect(headerErrors(emptyHeader(), today)).toMatchObject({ docNumber: 'Escribe el número de la factura', issueDate: 'Indica la fecha de emisión' })
  })

  it('las líneas incluidas exigen cantidad dentro de lo pendiente, precio con dos decimales y destinación', () => {
    expect(rowErrors([row()])).toEqual({})
    expect(rowErrors([row({ include: false, unitPrice: '' })])).toEqual({})
    expect(rowErrors([row({ qty: 6, unitPrice: '1.234', destination: null, taxAmount: 'x' })])['line-1']).toEqual({
      qty: 'Solo faltan 5 por facturar', unitPrice: 'Usa máximo dos decimales', destination: 'Elige cómo vendes este producto', taxAmount: 'Escribe solo números, con máximo dos decimales'
    })
    expect(lineBaseMinor(row({ qty: 3, unitPrice: '10.5' }))).toBe(BigInt(3150))
    expect(lineBaseMinor(row({ unitPrice: '' }))).toBeNull()
  })

  it('sin impuesto calculado dice qué falta; «Calculando…» solo mientras el servidor calcula', () => {
    expect(missingTaxText(row({ qty: 0 }), 'LOADING')).toBe('Falta la cantidad')
    expect(missingTaxText(row({ qty: 0, unitPrice: '' }), 'READY')).toBe('Falta la cantidad')
    expect(missingTaxText(row({ unitPrice: '' }), 'LOADING')).toBe('Falta el costo')
    expect(missingTaxText(row({ include: false, qty: 0 }), 'LOADING')).toBe('—')
    expect(missingTaxText(row(), 'LOADING')).toBe('Calculando…')
    expect(missingTaxText(row(), 'ERROR')).toBe('No se pudo calcular')
    expect(missingTaxText(row(), 'UNAVAILABLE')).toBe('Al registrar')
    expect(missingTaxText(row(), 'READY')).toBe('—')
  })

  it('cada paso explica qué falta; la revisión se bloquea con impuestos fuera de tolerancia', () => {
    const base = { flow: 'RECEIVED' as const, thirdPartyId: 's-1', supplierConfirmed: true, supplierChecking: false, header: { ...emptyHeader(), docNumber: '1', issueDate: '2026-12-01' }, rows: [row()], today, prefillPending: false, taxIssues: 0 }
    expect(stepStates(base).map(state => state.complete)).toEqual([true, true, true, true])
    expect(stepStates({ ...base, thirdPartyId: '' })[0].blocker).toBe('Selecciona el proveedor')
    expect(stepStates({ ...base, rows: [] })[2].blocker).toBe('Incluye al menos una línea por facturar')
    expect(stepStates({ ...base, flow: 'DIRECT', rows: [] })[2].blocker).toBe('Agrega al menos un producto')
    expect(stepStates({ ...base, taxIssues: 1, taxIssueCodes: ['PURCHASE_TAX_MISMATCH'] })[3]).toEqual({ complete: false, blocker: 'Hay impuestos fuera de la tolerancia permitida' })
    expect(stepStates({ ...base, taxIssues: 2, taxIssueCodes: ['PURCHASE_TAX_MISMATCH', 'PURCHASE_SUPPLIER_PROFILE_MISSING'] })[3]).toEqual({ complete: false, blocker: 'El proveedor no tiene perfil tributario: complétalo en Proveedores antes de registrar' })
    expect(stepStates({ ...base, taxIssues: 2, taxIssueCodes: ['PURCHASE_TAX_MISMATCH', 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE'] })[3]).toEqual({ complete: false, blocker: 'El proveedor no es responsable de IVA: quita el impuesto de las líneas marcadas' })
    expect(stepStates({ ...base, taxIssues: 1, taxIssueCodes: ['PURCHASE_LINE_PRICE_INVALID'] })[3]).toEqual({ complete: false, blocker: 'Hay productos que no se pueden registrar: revisa los marcados' })
    // El impuesto inválido se corrige en la mercancía: no se deja avanzar a la revisión.
    expect(stepStates({ ...base, taxIssues: 1, taxIssueCodes: ['PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE'] })[2]).toEqual({ complete: false, blocker: 'El proveedor no es responsable de IVA: quita el impuesto de las líneas marcadas' })
    expect(stepStates({ ...base, rows: [row({ destination: null })] })[2].blocker).toBe('Completa la cantidad, el costo unitario y cómo vendes cada producto')
  })

  it('cada código de la vista previa tiene su texto por línea', () => {
    expect(lineIssueMessage('PURCHASE_TAX_MISMATCH')).toBe('El valor del impuesto no coincide con la tarifa')
    expect(lineIssueMessage('PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE')).toBe('Este proveedor no puede cobrar IVA')
    expect(lineIssueMessage('PURCHASE_SUPPLIER_PROFILE_MISSING')).toBe('Al proveedor le falta su información tributaria')
    expect(lineIssueMessage('PURCHASE_LINE_PRICE_INVALID')).toBe('El costo unitario no es válido')
    expect(lineIssueMessage('OTRO')).toBe('Esta línea no se puede registrar así')
  })

  it('la responsabilidad de IVA del proveedor se toma de la versión vigente a la emisión, como el backend', () => {
    const profiles = [
      { vatResponsible: false, validFrom: '2026-01-01', validTo: '2026-12-18' },
      { vatResponsible: true, validFrom: '2026-12-18', validTo: null }
    ]
    expect(vatResponsibleAt(profiles, '2026-12-10')).toBe(false)
    expect(vatResponsibleAt(profiles, '2026-12-18')).toBe(true)
    // Sin versión vigente (emisión anterior al primer perfil) se usa la primera.
    expect(vatResponsibleAt([profiles[1]], '2026-06-01')).toBe(true)
    expect(vatResponsibleAt([], '2026-12-10')).toBeNull()
    expect([...VAT_CHARGING_CODES].sort()).toEqual(['IVA_19', 'IVA_5'])
  })

  it('el foco va al primer problema en orden de lectura', () => {
    const rows = [row({ key: 'a', include: false, unitPrice: '' }), row({ key: 'b', destination: null }), row({ key: 'c', unitPrice: '' })]
    expect(firstProblemField(rows, rowErrors(rows), new Map())).toBe('destination-b')
    expect(firstProblemField(rows, rowErrors(rows), new Map([['b', 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE']]))).toBe('tax-b')
    expect(firstProblemField(rows, rowErrors(rows), new Map([['b', 'PURCHASE_TAX_MISMATCH']]))).toBe('tax-amount-b')
    expect(firstProblemField([row()], {}, new Map())).toBeNull()
  })

  it('los importes de un grupo muestran centavos si alguno los tiene, sin perder precisión', () => {
    const integer = moneyGroup(['45005.00', '2250.00'])
    const decimal = moneyGroup(['45005.00', '2250.25', BigInt(4500050)])
    expect(integer('45005.00')).not.toMatch(/[,.]00$/)
    expect(decimal('45005.00')).toMatch(/,00$/)
    expect(decimal('2250.25')).toMatch(/2\.250,25$/)
  })
})
