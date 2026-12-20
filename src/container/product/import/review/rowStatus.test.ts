import type { ProductImportRow } from 'npm-pkg-hook'

import { rowStatus } from './rowStatus'

jest.mock('npm-pkg-hook', () => ({}))

const row = (patch: Partial<ProductImportRow>): ProductImportRow => ({
  id: 'r', rowNumber: 2, name: 'Gaseosa', barcode: '770', sku: null, category: null, salePrice: '3500.00', unitCost: '2100.00', quantity: 24, supplier: null,
  supplierSku: null, taxCode: null, kind: 'NEW', state: 'READY', action: 'CREATE', stockMode: 'OPENING', quantityMode: 'ADD', updateFields: [], matchProductId: null,
  matches: [], categoryId: null, createCategory: false, supplierId: null, linkSupplier: false, documentKey: null, adjustReason: null, currentStock: null,
  resultingStock: null, issues: [], profit: null, productId: null, error: null, ...patch
} as unknown as ProductImportRow)

describe('rowStatus: validación progresiva del paso 2', () => {
  it('la factura de compra queda pendiente para el paso de inventario y no se corrige aquí', () => {
    const status = rowStatus(row({ state: 'NEEDS_DECISION', stockMode: 'PURCHASE', issues: [{ level: 'WARNING', code: 'PURCHASE_DOCUMENT_REQUIRED', field: null, message: 'Indica a qué factura del proveedor pertenece esta compra.' }] }))
    expect(status).toMatchObject({ validation: 'later', label: 'Pendiente', reason: 'Completarás la factura del proveedor en el paso de inventario' })
  })

  it('D-01: el IVA de compra faltante queda pendiente para el paso de inventario', () => {
    const status = rowStatus(row({ state: 'NEEDS_DECISION', stockMode: 'PURCHASE', issues: [{ level: 'WARNING', code: 'PURCHASE_TAX_REQUIRED', field: 'purchaseTaxCode', message: 'Indica el impuesto de compra.' }] }))
    expect(status).toMatchObject({ validation: 'later', reason: 'Indicarás el IVA de compra de la factura en el paso de inventario' })
  })

  it('un error de la fila se corrige aquí y señala su celda', () => {
    expect(rowStatus(row({ state: 'BLOCKED', issues: [{ level: 'ERROR', code: 'MONEY_INVALID', field: 'salePrice', message: 'Precio inválido.' }] })))
      .toMatchObject({ validation: 'fix', field: 'salePrice', reason: 'Precio inválido.' })
  })

  it('una coincidencia dudosa se decide aquí; una advertencia no bloquea; lo omitido se distingue', () => {
    expect(rowStatus(row({ kind: 'AMBIGUOUS', state: 'NEEDS_DECISION', action: 'SKIP' })).validation).toBe('decide')
    expect(rowStatus(row({ issues: [{ level: 'WARNING', code: 'COST_ABOVE_PRICE', field: 'unitCost', message: 'Pérdida.' }] })).validation).toBe('warning')
    expect(rowStatus(row({ state: 'SKIPPED', action: 'SKIP' })).validation).toBe('skipped')
    expect(rowStatus(row({})).validation).toBe('ready')
  })
})
