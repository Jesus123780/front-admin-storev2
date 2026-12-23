import { render, screen } from '@testing-library/react'
import type { SupplierInvoiceTaxPreview } from 'npm-pkg-hook'
import React from 'react'

import type { DraftRow } from './invoice-draft'
import { MerchandiseSummary } from './MerchandiseSummary'

jest.mock('pkg-components', () => ({
  Icon: () => null,
  formatExactMoney: (value: string | bigint, options?: { hideZeroCents?: boolean }) => {
    const text = typeof value === 'bigint' ? (Number(value) / 100).toFixed(2) : value
    return `$ ${options?.hideZeroCents ? text.replace(/\.00$/, '') : text}`
  }
}))

const row = (patch: Partial<DraftRow> = {}): DraftRow => ({
  key: 'a', receiptLineId: 'a', receiptNumber: 1, label: 'Postobón', reference: null, pending: 10, receivedCost: '4500.50',
  include: true, qty: 10, unitPrice: '4500.50', taxCode: 'IVA_5', taxAmount: '', destination: null, ...patch
})

const preview = (patch: Partial<SupplierInvoiceTaxPreview>): SupplierInvoiceTaxPreview => ({
  tolerance: '1.00', subtotal: '45005.00', tax: '0.00', deductible: '0.00', nonRecoverable: '0.00', pendingTax: '0.00', excludedTax: '0.00',
  total: '45005.00', provisional: false, supplierVatResponsible: true, lines: [], ...patch
})

describe('Resumen de la mercancía', () => {
  it('un impuesto inválido no se suma ni aparece como descontable, y el total queda provisional con lo que falta', () => {
    render(<MerchandiseSummary calculation='READY' loading={false} pendingReasons={['Quita el IVA de 1 producto: el proveedor no lo puede cobrar']} preview={preview({ excludedTax: '2250.25', provisional: true, supplierVatResponsible: false })} rows={[row()]} />)
    expect(screen.queryByText(/descuentas/)).toBeNull()
    expect(screen.getByText(/Impuestos que no corresponden/)).toBeInTheDocument()
    expect(screen.getByText('$ 2250.25')).toBeInTheDocument()
    // Con centavos en el grupo, todas las cifras los muestran.
    expect(screen.getAllByText('$ 45005.00')).toHaveLength(2)
    expect(screen.getByText('Provisional')).toBeInTheDocument()
    expect(screen.getByText('Quita el IVA de 1 producto: el proveedor no lo puede cobrar')).toBeInTheDocument()
    expect(screen.getByText('1 producto · 10 unidades')).toBeInTheDocument()
  })

  it('sin destino el IVA queda por definir: ni descontable ni costo', () => {
    render(<MerchandiseSummary calculation='READY' loading={false} pendingReasons={['Indica cómo vendes 1 producto']} preview={preview({ tax: '2250.25', pendingTax: '2250.25', total: '47255.25', provisional: true })} rows={[row()]} />)
    expect(screen.getByText('Por definir: falta indicar cómo lo vendes')).toBeInTheDocument()
    expect(screen.queryByText(/descuentas/)).toBeNull()
    expect(screen.queryByText(/se suma al costo/)).toBeNull()
    expect(screen.getByText('$ 47255.25')).toBeInTheDocument()
  })

  it('con todo completo distingue IVA descontable e impuesto al costo y confirma que está listo', () => {
    render(<MerchandiseSummary calculation='READY' loading={false} pendingReasons={[]} preview={preview({ tax: '2250.25', deductible: '2000.00', nonRecoverable: '250.25', total: '47255.25' })} rows={[row({ destination: 'TAXED' })]} />)
    expect(screen.getByText('IVA que descuentas en tu declaración')).toBeInTheDocument()
    expect(screen.getByText('Impuesto que se suma al costo')).toBeInTheDocument()
    expect(screen.queryByText('Provisional')).toBeNull()
    expect(screen.getByText(/Todo listo/)).toBeInTheDocument()
  })

  it('el subtotal se calcula al instante aunque la vista previa vaya atrasada', () => {
    render(<MerchandiseSummary calculation='READY' loading pendingReasons={[]} preview={preview({ subtotal: '100.00' })} rows={[row({ qty: 3, unitPrice: '0.33' })]} />)
    expect(screen.getByText('$ 0.99')).toBeInTheDocument()
    expect(screen.queryByText(/Todo listo/)).toBeNull()
  })

  it.each([
    ['sin cantidad', row({ qty: 0 }), 'LOADING', 'Al completar cantidades y costos'],
    ['sin costo', row({ unitPrice: '' }), 'LOADING', 'Al completar cantidades y costos'],
    ['calculando', row(), 'LOADING', 'Calculando…'],
    ['con error', row(), 'ERROR', 'No se pudo calcular'],
    ['sin permiso', row(), 'UNAVAILABLE', 'Al registrar la factura']
  ] as const)('impuestos %s: dice el motivo real', (_name, line, calculation, text) => {
    render(<MerchandiseSummary calculation={calculation} loading={false} pendingReasons={[]} preview={null} rows={[line]} />)
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})
