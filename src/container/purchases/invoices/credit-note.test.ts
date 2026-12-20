import type { SupplierInvoiceLine } from 'npm-pkg-hook'

import {
  creditHeaderErrors, type CreditRow, initialRows, previewCredit
} from './credit-note'

jest.mock('pkg-components', () => ({}))

const rice: SupplierInvoiceLine = {
  id: 'a', lineNo: 1, receiptLineId: 'r1', unitType: 'PRODUCT', unitId: 'product', unitName: 'Arroz',
  qty: 8, unitPrice: '120.00', base: '960.00', taxCode: 'IVA_19', destination: 'TAXED', tax: '182.40',
  deductible: '182.40', nonRecoverable: '0.00', deductReason: 'DEDUCTIBLE', provisional: '800.00',
  costAdjustment: '160.00', soldAdjustment: '0.00'
}
const coffee = { ...rice, id: 'b', lineNo: 2, unitName: 'Café', qty: 1, base: '120.00', tax: '22.80' }
const invoice = { lines: [rice, coffee], balance: '1285.20' }
const row: CreditRow = { kind: 'RETURN', selected: true, qty: '1', base: '' }

describe('nota crédito de proveedor', () => {
  it('valida la fecha del negocio, número y motivo como el servidor', () => {
    const today = '2026-12-18'
    const header = { docNumber: 'NC-902', issueDate: today, reason: 'Precio acordado' }
    expect(creditHeaderErrors(header, today)).toEqual({ docNumber: '', issueDate: '', reason: '' })
    for (const issueDate of ['', '2026-12-19', '2026-02-31', '18/12/2026']) {
      expect(creditHeaderErrors({ ...header, issueDate }, today).issueDate).toBeTruthy()
    }
    for (const docNumber of [' ', 'NC:2', '9'.repeat(31)]) {
      expect(creditHeaderErrors({ ...header, docNumber }, today).docNumber).toBeTruthy()
    }
    expect(creditHeaderErrors({ ...header, reason: '   ' }, today).reason).toBeTruthy()
    expect(creditHeaderErrors({ ...header, reason: 'a'.repeat(301) }, today).reason).toBeTruthy()
  })

  it('incluye automáticamente solo un producto único y no registra líneas vacías', () => {
    expect(initialRows([rice]).a.selected).toBe(true)
    expect(previewCredit(invoice, initialRows(invoice.lines))).toMatchObject({ valid: false, summary: null, lines: [] })
    expect(previewCredit(invoice, initialRows([rice])).valid).toBe(false)
  })

  it('combina devolución con base automática y rebaja sin mover unidades', () => {
    const credit = previewCredit(invoice, { a: row, b: { ...row, kind: 'PRICE', qty: '45', base: '70,00' } })
    expect(credit).toMatchObject({
      valid: true,
      summary: { subtotal: BigInt(19000), tax: BigInt(3610), total: BigInt(22610), remaining: BigInt(105910) },
      lines: [
        { invoiceLineId: 'a', qty: 1, base: null },
        { invoiceLineId: 'b', qty: 0, base: '70.00' }
      ]
    })
  })

  it('acepta un valor indicado en una devolución y omite los productos desmarcados', () => {
    const credit = previewCredit(invoice, { a: { ...row, base: ' 110,25 ' }, b: { ...row, selected: false, qty: '99' } })
    expect(credit.valid).toBe(true)
    expect(credit.lines).toEqual([{ invoiceLineId: 'a', qty: 1, base: '110.25' }])
    expect(credit.summary?.total).toBe(BigInt(13120))
  })

  it('redondea medios centavos por producto antes de sumar y permite agotar el saldo', () => {
    const lines = invoice.lines.map(line => ({ ...line, base: '1.00', tax: '0.05' }))
    const rebate: CreditRow = { ...row, kind: 'PRICE', base: '0.10' }
    const result = previewCredit({ lines, balance: '0.22' }, { a: rebate, b: rebate })
    expect(result.summary).toEqual({ subtotal: BigInt(20), tax: BigInt(2), total: BigInt(22), remaining: BigInt(0) })
    expect(result.valid).toBe(true)
  })

  it('rechaza cantidades fraccionarias, inválidas y superiores a lo facturado', () => {
    for (const qty of ['-1', '0', '', '1.5', '1e1', '2uds', '9']) {
      const result = previewCredit(invoice, { a: { ...row, qty }, b: row })
      expect(result.errors.a.qty).toBeTruthy()
      expect(result.valid).toBe(false)
      expect(result.summary).toBeNull()
    }
  })

  it('rechaza precios ambiguos, no positivos o mayores que la base facturada', () => {
    for (const base of ['', '0', '-1', '4.000', '1,999', '1 500', '961.00']) {
      const result = previewCredit(invoice, { a: { ...row, kind: 'PRICE', base } })
      expect(result.valid).toBe(false)
      expect(result.errors.a.base).toBeTruthy()
    }
  })

  it('bloquea antes de enviar si el total con impuesto supera el saldo abierto', () => {
    const result = previewCredit({ ...invoice, balance: '142.79' }, { a: row })
    expect(result).toMatchObject({ valid: false, exceeds: true, summary: { total: BigInt(14280) } })
  })
})
