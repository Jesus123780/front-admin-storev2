import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { ProductImportRow } from 'npm-pkg-hook'
import React from 'react'

import { StockTable } from './StockTable'

jest.mock('pkg-components', () => jest.requireActual<{ pkgComponentsMock: object }>('../testMocks').pkgComponentsMock)

const TAXES = [{ value: 'IVA_19', label: 'IVA 19%' }, { value: 'IVA_5', label: 'IVA 5%' }, { value: 'IVA_EXCLUIDO', label: 'Excluido de IVA' }]
const row = (patch: Partial<ProductImportRow>): ProductImportRow => ({
  id: 'r-1', rowNumber: 2, name: 'Arroz', barcode: null, sku: null, category: null, salePrice: '23800.00', unitCost: '10000.00', quantity: 10,
  supplier: 'Andina', supplierSku: null, taxCode: 'IVA_19', purchaseTaxCode: null, costIncludesTax: null, purchaseDestination: null,
  kind: 'NEW', state: 'NEEDS_DECISION', action: 'CREATE', stockMode: 'PURCHASE', quantityMode: 'ADD', updateFields: [], matchProductId: null, matches: [],
  categoryId: null, createCategory: false, supplierId: 's-1', linkSupplier: true, documentKey: 'F-1', adjustReason: null, currentStock: null, resultingStock: 10,
  issues: [{ level: 'WARNING', code: 'PURCHASE_TAX_REQUIRED', field: 'purchaseTaxCode', message: 'Indica el impuesto de compra de esta línea de la factura.' }],
  profit: null, productId: null, error: null, ...patch
} as ProductImportRow)

const renderTable = (rows: ProductImportRow[], onSave = jest.fn(async () => true)) => {
  render(
    <StockTable
      canTax={false} disabled={false} documents={[{ key: 'F-1', supplierId: 's-1', supplierName: 'Andina', docKind: 'ELECTRONIC_INVOICE', docPrefix: 'FE', docNumber: '1', issueDate: '2026-03-31', dueDate: null }]}
      loading={false} rows={rows} selected={new Set()} selectionFull={false} taxOptions={TAXES}
      onInvoice={jest.fn()} onSave={onSave} onToggle={jest.fn()} onTogglePage={jest.fn()}
    />
  )
  return onSave
}

describe('StockTable — impuesto de compra (D-01)', () => {
  it('una compra sin IVA de compra muestra el aviso y deja elegirlo; no toma el impuesto de venta', () => {
    const onSave = renderTable([row({})])
    expect(screen.getByText('Indica el impuesto de compra de esta línea de la factura.')).toBeTruthy()
    const select = screen.getByLabelText('IVA de compra, fila 2') as HTMLSelectElement
    expect(select.value).toBe('')
    fireEvent.change(select, { target: { value: 'IVA_5' } })
    expect(onSave).toHaveBeenCalledWith({ id: 'r-1', purchaseTaxCode: 'IVA_5' })
  })

  it('base del costo y destinación se guardan con los valores del servidor', () => {
    const onSave = renderTable([row({ purchaseTaxCode: 'IVA_19', costIncludesTax: true, purchaseDestination: 'TAXED', issues: [], state: 'READY' })])
    expect((screen.getByLabelText('Base del costo, fila 2') as HTMLSelectElement).value).toBe('SI')
    expect((screen.getByLabelText('¿Este producto lo vendes con IVA?, fila 2') as HTMLSelectElement).value).toBe('TAXED')
    fireEvent.change(screen.getByLabelText('Base del costo, fila 2'), { target: { value: 'NO' } })
    expect(onSave).toHaveBeenCalledWith({ id: 'r-1', costIncludesTax: 'No' })
    fireEvent.change(screen.getByLabelText('¿Este producto lo vendes con IVA?, fila 2'), { target: { value: 'EXCLUDED' } })
    expect(onSave).toHaveBeenCalledWith({ id: 'r-1', purchaseDestination: 'EXCLUDED' })
  })

  it('una fila que no entra como compra no muestra los campos de compra', () => {
    renderTable([row({ stockMode: 'OPENING', documentKey: null, issues: [], state: 'READY' })])
    expect(screen.queryByLabelText('IVA de compra, fila 2')).toBeNull()
  })
})
