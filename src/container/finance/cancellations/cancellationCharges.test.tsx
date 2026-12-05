import { render, screen } from '@testing-library/react'
import type { SaleCancellationView } from 'npm-pkg-hook'

import { observations, retainedCharges } from './cancellationFlow'
import { CancellationSummary, saleRows } from './CancellationSummary'

/** Regresión T-60981564: propina 5.000 cobrada en efectivo (sin auditoría contable aún: no solicitable). */
const t60981564 = (overrides: Partial<SaleCancellationView> = {}): SaleCancellationView => ({
  operationId: null, operationPhase: null, fiscalStatus: null, fiscalDocumentReference: null, fiscalIssuedAt: null,
  providerReference: null, providerAmountMinor: null, providerSettledAt: null, providerVerifiedAt: null,
  saleId: '18db2c80', saleReference: 'T-60981564', historicalState: 4,
  cancellationStatus: 'CHARGES_REQUIRE_MANUAL_RECONCILIATION', commercialStatus: 'NOT_REFUNDED', canRequest: false,
  paymentKind: null, originalMerchandiseMinor: '3603556', originalCollectedMinor: null, excludedChargesMinor: null,
  confirmedRefundMinor: '0', pendingRefundMinor: '0', effectiveMerchandiseMinor: null,
  verified: false, kardexVerified: true, cashVerified: true, providerVerified: null,
  issues: ['CANCELLATION_CHARGES_REQUIRE_MANUAL_RECONCILIATION'],
  charges: {
    paymentKind: 'CASH', confirmedCollections: 1, pendingCollections: 0, appliedMinor: '4103556', settledMinor: '4100000',
    roundingMinor: '-3556', merchandiseMinor: '3603556', tipMinor: '500000', deliveryMinor: '0', unexplainedMinor: '0'
  },
  blockers: [],
  latestCancellationRefund: null, lines: [], ...overrides
} as SaleCancellationView)

describe('observations', () => {
  it('una diferencia financiera se explica con su importe en lugar del aviso genérico', () => {
    const notes = observations(t60981564({ blockers: [{ code: 'CANCELLATION_UNEXPLAINED_CHARGE', amountMinor: '10000' }] }))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatch(/^Diferencia de .*100/)
  })

  it('sin motivos del servidor conserva el aviso genérico (compatibilidad)', () => {
    expect(observations(t60981564({ blockers: [] }))).toEqual(['El cobro no cuadra con la mercancía, la propina y el domicilio: requiere revisión manual.'])
  })

  it('las demás observaciones se mantienen', () => {
    const notes = observations(t60981564({ issues: ['CANCELLATION_CHARGES_REQUIRE_MANUAL_RECONCILIATION', 'CANCELLATION_LEGACY_SALE'],
      blockers: [{ code: 'CANCELLATION_SETTLEMENT_MISMATCH', amountMinor: '-3556' }] }))
    expect(notes).toEqual([expect.stringMatching(/^Lo recibido difiere/), 'Venta histórica sin total neto verificable.'])
  })
})

describe('retainedCharges', () => {
  const eligible = (overrides: Partial<SaleCancellationView> = {}) => t60981564({
    cancellationStatus: 'ELIGIBLE', canRequest: true, issues: [], blockers: [], paymentKind: 'CASH',
    originalCollectedMinor: '4100000', excludedChargesMinor: '500000', ...overrides
  })

  it('T-60981564: conserva la propina y exige confirmar exactamente lo que dice el servidor', () => {
    const retained = retainedCharges(eligible())
    expect(retained).toMatchObject({ totalMinor: '500000', items: [{ key: 'tip', minor: '500000' }] })
    expect(retained?.explanation).toContain('Propinas por pagar')
  })

  it('sin cargos o sin solicitud posible no pide confirmación', () => {
    expect(retainedCharges(eligible({ excludedChargesMinor: '0' }))).toBeNull()
    expect(retainedCharges(t60981564())).toBeNull()
    expect(retainedCharges(null)).toBeNull()
  })

  it('propina y domicilio se listan por separado', () => {
    const view = eligible({ excludedChargesMinor: '800000',
      charges: { ...(t60981564().charges ?? {}), deliveryMinor: '300000' } as SaleCancellationView['charges'] })
    expect(retainedCharges(view)?.items.map(i => i.key)).toEqual(['tip', 'delivery'])
  })
})

describe('saleRows', () => {
  it('muestra el desglose real del cobro aunque la venta no sea cancelable', () => {
    const rows = saleRows(t60981564())
    expect(rows.map(r => r.key)).toEqual(['merchandise', 'tip', 'applied', 'rounding', 'settled', 'confirmed', 'pending', 'net'])
    expect(rows.find(r => r.key === 'settled')).toMatchObject({ label: 'Efectivo recibido', value: '41000.00' })
    expect(rows.find(r => r.key === 'rounding')?.value).toBe('-35.56')
    expect(rows.some(r => r.value === 'No registrado')).toBe(false)
  })

  it('sin desglose del servidor usa los campos heredados', () => {
    expect(saleRows(t60981564({ charges: null })).map(r => r.key).slice(0, 3)).toEqual(['merchandise', 'collected', 'excluded'])
  })
})

describe('CancellationSummary', () => {
  it('no presenta un importe para el cliente cuando la cancelación no se puede solicitar', () => {
    render(<CancellationSummary view={t60981564()} cash={false} quote={null} cashOption={null} remainingMinor='3603556'
      detailsOpen={false} onToggleDetails={() => undefined} />)
    expect(screen.queryByText('El cliente recibirá')).not.toBeInTheDocument()
    expect(screen.getByText('Sin devolución automática')).toBeInTheDocument()
  })
})
