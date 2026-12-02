import { impactChangeOf, taxProfileImpactSummary } from './taxProfileImpact'

describe('R10.03 taxProfileImpact (admin)', () => {
  it('solo envía las llaves fiscales que el back simula', () => {
    expect(impactChangeOf({ receiptCopies: 2, taxEnabled: true, taxDefaultCode: null })).toEqual({ taxEnabled: true, taxDefaultCode: null })
    expect(impactChangeOf({ receiptCopies: 2 })).toBeNull()
  })

  it('resumen con etiquetas del catálogo y códigos especiales; null sin datos', () => {
    expect(taxProfileImpactSummary({ total: 2, changed: 0, before: [], after: [{ code: 'INVALID', count: 2 }] }, []))
      .toBe('Productos por impuesto — Antes: ninguno. Después: Código inválido: 2. Cambian 0 de 2.')
    expect(taxProfileImpactSummary(null)).toBeNull()
  })
})
