import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { CorrectionDocument, CorrectionPrint } from './CorrectionPrint'
import type { CorrectionQuote, SaleCorrection } from './types'

const mockPrint = jest.fn()
jest.mock('../../fiscal/printNode', () => ({ printNode: (node: HTMLElement, title: string) => { mockPrint(node.textContent, title) } }))
jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatDateTime: (value: string) => value }), useStore: () => [{ storeName: 'Panadería Sol', NitStore: '900-1' }] }))
jest.mock('pkg-components', () => ({ Icon: () => null }))
jest.mock('../refunds/refundMoney', () => ({ formatMinor: (minor: string) => `$${Number(minor) / 100}` }))

const side = (over = {}) => ({ methodName: 'Efectivo', paymentKind: 'CASH', netMinor: '1500000', taxMinor: '0', discountMinor: '0', settledMinor: '1500000', lines: [{ name: 'Hamburguesa', quantity: 1, free: false, extras: ['1 × Queso'], amountMinor: '1500000' }], ...over })
const quote = (over: Partial<CorrectionQuote> = {}): CorrectionQuote => ({
  kind: 'CONTENT', saleReference: 'T-1', soldAt: 'ayer', registerName: 'Caja 1', drawerName: 'Caja 1', changes: ['Hamburguesa pasa a cortesía'], originalSessionStatus: 'OPEN', settlement: 'ORIGINAL_OPEN', before: side(),
  after: side({ netMinor: '0', settledMinor: '0', lines: [{ name: 'Hamburguesa', quantity: 1, free: true, extras: [], amountMinor: '0' }] }), differenceMinor: '-1500000', cashDeltaMinor: '-1500000', customerDeltaMinor: '-1500000',
  inventory: [{ name: 'Pan', delta: 1 }, { name: 'Arroz', delta: -2 }], profitDeltaMinor: '-777700', fiscal: null, roundingOptions: null, warnings: [{ code: 'COURTESY_REFUND', message: 'Queda como cortesía' }], blockers: [], ...over
})
const correction = (over: Partial<SaleCorrection> = {}): SaleCorrection => ({
  id: 'c-1', saleReference: 'T-1', kind: 'CONTENT', status: 'APPLIED', quote: quote(), quoteHash: 'h', reasonCode: 'OTHER', reason: 'Se le regaló', requestedByName: 'Cajera', requestedAt: 'r', approvedByName: 'Dueña', approvedAt: 'a', approvalExpiresAt: null,
  rejectedByName: null, rejectedAt: null, rejectReason: null, appliedByName: 'Cajera', appliedAt: 'p', resultReference: 'T-1-V2', mine: true, expired: false, ...over
})
const text = (value: SaleCorrection, status = 'Aplicada') => {
  const { container } = render(<CorrectionDocument correction={value} status={status} cause='Otro' printedAt='hoy' store={{ name: 'Panadería Sol', logo: '', nit: '900-1', address: '', phone: '' }} />)
  return container.textContent ?? ''
}

describe('Comprobante de una corrección', () => {
  it('cortesía aplicada: antes y después, dinero, inventario y responsables; sin la ganancia', () => {
    const printed = text(correction())
    for (const part of ['Panadería Sol', 'NIT 900-1', 'Quedó comoT-1-V2', 'Otro: Se le regaló', '1 × Hamburguesa + 1 × Queso$15000', '1 × Hamburguesa (cortesía)$0', '$15000 → $0', 'Devolución al cliente (Efectivo)$15000', 'Efectivo esperado en «Caja 1»− $15000', 'Pan: vuelven 1', 'Arroz: salen 2', 'AutorizóDueña · a', 'Cliente: recibí $15000', 'Impreso: hoy']) {expect(printed).toContain(part)}
    expect(printed).not.toContain('7777'); expect(printed).not.toContain('no se ha aplicado')
  })
  it('medio de pago con la caja ya cerrada: lo explica el conteo y no firma el cliente', () => {
    const printed = text(correction({ kind: 'PAYMENT', resultReference: null, quote: quote({ kind: 'PAYMENT', settlement: 'COUNT', customerDeltaMinor: '0', cashDeltaMinor: '0', inventory: [], warnings: [], after: side({ methodName: 'Nequi', paymentKind: 'DIGITAL_WALLET' }) }) }))
    for (const part of ['Corrección del medio de pago', 'Efectivo → Nequi', 'El cliente no paga ni recibe dinero', 'ya cerró']) {expect(printed).toContain(part)}
    expect(printed).not.toContain('recibí'); expect(printed).not.toContain('Productos antes'); expect(printed).not.toContain('Quedó como')
  })
  it('cobro adicional con redondeo, impuestos, descuento, otra caja y documento electrónico', () => {
    const printed = text(correction({ quote: quote({ customerDeltaMinor: '505000', cashDeltaMinor: '505000', drawerName: 'Caja 2', before: side({ taxMinor: '100' }), after: side({ netMinor: '2001000', settledMinor: '2005000', taxMinor: '200', discountMinor: '300' }), fiscal: { code: 'FISCAL_NOTE', message: 'Saldrá una nota' } }) }))
    for (const part of ['Cobro adicional al cliente (Efectivo)$5050', 'Efectivo esperado en «Caja 2»+ $5050', 'Se corrige desdeCaja 2', 'Descuento$0 → $3', 'Impuestos$1 → $2', 'Cobrado, con redondeo y cargos$15000 → $20050', 'Saldrá una nota']) {expect(printed).toContain(part)}
  })
  it('pedida o descartada: dice que no se aplicó, sin afirmar nada de la venta, y no lleva firmas', () => {
    const pending = text(correction({ status: 'REQUESTED', approvedAt: null, appliedAt: null, resultReference: null }), 'Espera al propietario')
    expect(pending).toContain('Estado: Espera al propietario'); expect(pending).toContain('Esta corrección no se ha aplicado.'); expect(pending).not.toContain('la venta no ha cambiado'); expect(pending).not.toContain('recibí'); expect(pending).not.toContain('Autorizó')
    const rejected = text(correction({ status: 'REJECTED', appliedAt: null, rejectedAt: 'd', rejectedByName: 'Dueña', rejectReason: 'No procede' }), 'Descartada')
    expect(rejected).toContain('DescartóDueña · d'); expect(rejected).toContain('Motivo del descarteNo procede')
  })
  it('avisos: el papel que firma el cliente solo lleva los suyos; el documento interno, todos', () => {
    const internal = ['CUSTOMER_PRESENT', 'COURTESY_REFUND', 'CHARGES_KEPT', 'BELOW_MINIMUM_FLOAT', 'PROOF_MISSING', 'PROOF_REPEATED', 'CODIGO_NUEVO']
    const warnings = [...internal, 'PROOF'].map(code => ({ code, message: `aviso-${code}.` }))
    const fiscal = { code: 'FISCAL_NOTE', message: 'aviso-FISCAL_NOTE.' }
    const signed = text(correction({ quote: quote({ warnings, fiscal }) }))
    for (const code of ['PROOF', 'FISCAL_NOTE']) {expect(signed).toContain(`aviso-${code}.`)}
    expect(signed).toContain('como la propina o el domicilio, no se devuelven con esta corrección.')
    for (const code of internal) {expect(signed).not.toContain(`aviso-${code}.`)}
    const plain = text(correction()); expect(plain).not.toContain('Avisos'); expect(plain).not.toContain('no se devuelven')
    const pending = correction({ status: 'REQUESTED', appliedAt: null, resultReference: null, quote: quote({ warnings, fiscal }) })
    const charged = correction({ quote: quote({ warnings, fiscal, customerDeltaMinor: '500000' }) })
    for (const printed of [text(pending), text(charged)]) {
      for (const code of [...internal, 'PROOF', 'FISCAL_NOTE']) {expect(printed).toContain(`aviso-${code}.`)}
      expect(printed).not.toContain('no se devuelven')
    }
  })
  it('el botón imprime una vez por clic y retira el documento de la pantalla', () => {
    render(<CorrectionPrint correction={correction()} status='Aplicada' cause='Otro' />)
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir la corrección de T-1' }))
    expect(mockPrint).toHaveBeenCalledTimes(1); expect(mockPrint).toHaveBeenCalledWith(expect.stringContaining('Panadería Sol'), 'Corrección T-1'); expect(document.querySelector('article')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir la corrección de T-1' })); expect(mockPrint).toHaveBeenCalledTimes(2)
  })
})
