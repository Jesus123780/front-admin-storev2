import { displayStatus, settlementDisplay } from './settlement'

describe('settlement display', () => {
  const concluded = { idStatus: 's4', name: 'CONCLUIDA', color: '#fff', backgroundColor: '#0a0', priority: 4, state: 4 }

  it('el estado financiero tiene prioridad y conserva el operativo como contexto', () => {
    const shown = displayStatus(concluded, { state: 'FULLY_REFUNDED', refundPending: false })
    expect(shown).toMatchObject({ name: 'DEVUELTA TOTALMENTE', idStatus: 's4' })
    expect((shown as { description?: string } | undefined)?.description).toContain('Estado operativo original: CONCLUIDA')
    expect(displayStatus(concluded, { state: 'PARTIALLY_REFUNDED', refundPending: false })?.name).toBe('DEVUELTA PARCIALMENTE')
    expect(displayStatus(concluded, { state: 'CANCELLED', refundPending: false })?.name).toBe('CANCELADA')
  })

  it('sin devolución se muestra el estado operativo tal cual', () => {
    expect(displayStatus(concluded, { state: 'PAID', refundPending: false })).toBe(concluded)
    expect(displayStatus(concluded, null)).toBe(concluded)
  })

  it('un reembolso pendiente se señala sin decir que hubo devolución', () => {
    expect(settlementDisplay({ state: 'PAID', refundPending: true })?.label).toBe('REEMBOLSO PENDIENTE')
  })

  it('usa tokens globales, no colores nuevos', () => {
    for (const state of ['FULLY_REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED'] as const) {
      const d = settlementDisplay({ state, refundPending: false })!
      expect(d.color).toMatch(/^var\(--color-/)
      expect(d.backgroundColor).toMatch(/^var\(--color-/)
    }
  })
  it('una devolución parcial con otro reembolso pendiente lo menciona', () => {
    expect(settlementDisplay({ state: 'PARTIALLY_REFUNDED', refundPending: true })?.description).toContain('reembolso pendiente')
  })
})
