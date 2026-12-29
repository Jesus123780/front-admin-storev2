import type { WalletAttempt, WalletCheckout } from 'npm-pkg-hook'

import { walletPanelProblem, walletPanelState } from './panel-state'

const attempt = (change: Partial<WalletAttempt>): WalletAttempt => ({ id: 'a', amountMinor: '100', status: 'PENDING', qrValue: 'QR', reference: 'R', transactionId: null, unconfirmed: false, lastCode: null, createdAt: '', ...change })
const checkout = (attempts: Array<Partial<WalletAttempt>>, change: Partial<WalletCheckout> = {}): WalletCheckout => {
  const all = attempts.map(attempt)

  return { id: 'c', saleReference: 'T-1', mode: 'VERIFIED', status: 'OPEN', saleTotalMinor: '100', walletTotalMinor: '100', receivedMinor: '0', outstandingMinor: '100', saleId: null, problem: null, environment: 'QA', createdAt: '', attempt: all.at(-1) ?? null, attempts: all, receipts: [], ...change }
}

describe('estado del panel de cobro con QR', () => {
  it.each([
    [[{ status: 'REQUESTING' }], 'requesting'], [[{ status: 'PENDING' }], 'waiting'], [[{ status: 'PENDING', unconfirmed: true }], 'unconfirmed'],
    [[{ status: 'REVERSAL_REQUIRED' }], 'reversal'], [[{ status: 'REVERSING' }], 'reversing'], [[{ status: 'REVIEW' }], 'review'],
    [[{ status: 'APPROVED' }], 'next'], [[{ status: 'CANCELLED' }], 'next'], [[{ status: 'FAILED' }], 'next'], [[], 'next'],
    [[{ status: 'REVIEW' }, { status: 'FAILED' }], 'review']
  ] as Array<[Array<Partial<WalletAttempt>>, string]>)('%j → %s', (attempts, state) => { expect(walletPanelState(checkout(attempts))).toBe(state) })

  it('el QR del comercio espera a una persona hasta completar el valor', () => {
    expect(walletPanelState(checkout([], { mode: 'MANUAL' }))).toBe('manual')
    expect(walletPanelState(checkout([{ status: 'APPROVED' }], { mode: 'MANUAL', outstandingMinor: '0' }))).toBe('registering')
  })

  it('con el dinero completo solo falta la venta', () => {
    expect(walletPanelState(checkout([{ status: 'APPROVED' }], { outstandingMinor: '0' }))).toBe('registering')
    expect(walletPanelState(checkout([{ status: 'APPROVED' }], { outstandingMinor: '0', problem: 'Caja cerrada' }))).toBe('unregistered')
  })

  it('explica por qué hay que generar otro QR', () => {
    expect(walletPanelProblem(checkout([{ status: 'CANCELLED' }]))).toMatch(/No se cobró nada/)
    expect(walletPanelProblem(checkout([{ status: 'APPROVED' }]))).toBeNull()
    expect(walletPanelProblem(checkout([{ status: 'PENDING' }]))).toBeNull()
  })

  it('no afirma que no hubo cobro si finanzas cerró la revisión o el QR soltado sigue siendo pagable', () => {
    expect(walletPanelProblem(checkout([{ status: 'FAILED', lastCode: 'INTERRUPTED' }]))).toMatch(/No se cobró nada/)
    const resolved = walletPanelProblem(checkout([{ status: 'FAILED', lastCode: 'RESOLVED' }]))
    expect(resolved).toMatch(/Finanzas cerró la revisión/)
    expect(resolved).not.toMatch(/No se cobró/)
    expect(walletPanelProblem(checkout([{ status: 'RELEASED' }]))).toMatch(/todavía se puede pagar/)
  })

  it('por revisar solo dice que llegó un pago si hay recibo', () => {
    const receipt = { id: 'r', externalId: 'x', amountMinor: '100', confirmedAt: '', verification: 'PROVIDER' as const, confirmedBy: null }
    expect(walletPanelProblem(checkout([{ status: 'REVIEW' }]))).toBeNull()
    expect(walletPanelProblem(checkout([{ status: 'REVIEW' }], { receipts: [{ ...receipt, status: 'HELD' }] }))).toBeNull()
    expect(walletPanelProblem(checkout([{ status: 'REVIEW' }], { receipts: [{ ...receipt, status: 'REVIEW' }] }))).toMatch(/Llegó un pago/)
  })
})
