import {
  checkRow, type ReceiveRow, summarize, toReceiptLines
} from './receive-draft'

const row = (patch: Partial<ReceiveRow> = {}): ReceiveRow => ({
  lineId: 'l1', unitId: 'p1', unitType: 'PRODUCT', name: 'Gaseosa', ordered: 3, receivedBefore: 1, pending: 2,
  qty: '2', unitCost: '4000.00', lotCode: '', expiresAt: '', ...patch
})

describe('receive-draft', () => {
  it('acepta lo pendiente y calcula el costo en centavos exactos', () => {
    expect(checkRow(row())).toMatchObject({ qty: 2, qtyError: null, costError: null, lineMinor: BigInt(800000) })
  })

  it('no permite recibir más de lo que falta', () => {
    expect(checkRow(row({ qty: '3' })).qtyError).toBe('Máximo 2: es lo que falta por recibir')
  })

  it('rechaza «4.000» para no leer el separador de miles como centavos', () => {
    expect(checkRow(row({ unitCost: '4.000' })).costError).toMatch(/Sin puntos de miles/)
  })

  it('explica la causa de cada costo inválido', () => {
    expect(checkRow(row({ unitCost: '-5' })).costError).toBe('El costo no puede ser negativo')
    expect(checkRow(row({ unitCost: '-5,50' })).costError).toBe('El costo no puede ser negativo')
    expect(checkRow(row({ unitCost: ',50' })).costError).toBe('Escribe el número completo, p. ej. 4000 o 4000,50')
    // Coma recién escrita, aún sin centavos: el valor ya es inequívoco (normalizeAmount la ignora).
    expect(checkRow(row({ unitCost: '4000,' }))).toMatchObject({ costError: null, costMinor: BigInt(400000), lineMinor: BigInt(800000) })
    expect(checkRow(row({ unitCost: '1.234.567' })).costError).toBe('Sin puntos de miles; coma solo para centavos')
    expect(checkRow(row({ unitCost: '-5' })).lineMinor).toBeNull()
  })

  it('acepta coma decimal para centavos', () => {
    expect(checkRow(row({ unitCost: '4000,5' })).lineMinor).toBe(BigInt(800100))
  })

  it('una fila en 0 no exige costo y queda pendiente', () => {
    const summary = summarize([row({ qty: '0', unitCost: '' }), row({ lineId: 'l2', pending: 4, qty: '1' })])
    expect(summary).toMatchObject({ units: 1, products: 1, pendingAfter: 5, valid: true, valueMinor: BigInt(400000) })
  })

  it('sin unidades no se puede registrar', () => {
    expect(summarize([row({ qty: '0' })]).blocker).toBe('Escribe cuántas unidades llegaron de al menos un producto.')
  })

  it('solo envía lo que llega hoy, con el costo normalizado', () => {
    const rows = [row({ unitCost: '4000,5', lotCode: ' L-1 ' }), row({ lineId: 'l2', qty: '0' })]
    expect(toReceiptLines(rows, summarize(rows).checks)).toEqual([
      { purchaseOrderLineId: 'l1', unitType: 'PRODUCT', unitId: 'p1', qty: 2, unitCost: '4000.50', lotCode: 'L-1', expiresAt: null }
    ])
  })
})
