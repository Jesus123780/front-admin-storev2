import { buildSaleOverview } from './saleOverview'

it('sin servicio a la mesa el atajo «Salón» no aparece; con él, sí', () => {
  const control = { known: true, enabled: false, registerId: null, registers: [], session: null, actorId: null }
  const labels = (offers: boolean) => JSON.stringify(buildSaleOverview(control as unknown as Parameters<typeof buildSaleOverview>[0],
    views => offers || !views.includes('tables')))
  expect(labels(true)).toContain('Salón')
  expect(labels(false)).not.toContain('Salón')
})
