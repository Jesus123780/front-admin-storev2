import { paymentAnnouncement, pendingAnnouncement, rejectionAnnouncement, totalAnnouncement } from './announcements'

describe('anuncios de caja', () => {
  it('total', () => {
    expect(totalAnnouncement(25500)?.segments).toEqual([{ event: 'total', amount: 25500 }])
    expect(totalAnnouncement(0)?.segments).toEqual([{ event: 'total', amount: 0 }])
  })

  it('total fuera de rango o con más de dos decimales: sin anuncio', () => {
    expect(totalAnnouncement(1_000_000_000)).toBeNull()
    expect(totalAnnouncement(25500.505)).toBeNull()
    expect(totalAnnouncement(null)).toBeNull()
  })

  it('total con centavos: conserva los centavos', () => {
    expect(totalAnnouncement(100.5)).toEqual({ id: 'total:10050', channel: 'total', segments: [{ event: 'total', amount: 100.5 }] })
  })

  it('pago y cambio con centavos; abono restado en centavos exactos', () => {
    expect(paymentAnnouncement({ id: 'V-1', paid: 100.5, change: 0.3 }).segments.slice(0, 2))
      .toEqual([{ event: 'pago', amount: 100.5, fallback: { event: 'confirmado' } }, { event: 'cambio', amount: 0.3 }])
    expect(paymentAnnouncement({ id: 'V-2', paid: 0.1, total: 0.3 }).segments[1])
      .toEqual({ event: 'saldo', amount: 0.2, fallback: { event: 'total', amount: 0.3 } })
  })

  it('pago confirmado: pago, cambio positivo y un solo agradecimiento al final', () => {
    const { id, segments } = paymentAnnouncement({ id: 'V-1', paid: 25500, change: 4500 })
    expect(id).toBe('payment:V-1')
    expect(segments).toEqual([
      { event: 'pago', amount: 25500, fallback: { event: 'confirmado' } }, { event: 'cambio', amount: 4500 }, { event: 'gracias' }
    ])
  })

  it.each([0, -100, 4500.505, null])('no anuncia cambio %p', (change) => {
    expect(paymentAnnouncement({ id: 'V-1', paid: 25500, change }).segments.map(s => s.event)).toEqual(['pago', 'gracias'])
  })

  it('importe no anunciable o cero: confirmación sin monto', () => {
    expect(paymentAnnouncement({ id: 'V-1', paid: 1_000_000_000 }).segments).toEqual([{ event: 'confirmado' }, { event: 'gracias' }])
    expect(paymentAnnouncement({ id: 'V-1', paid: 0 }).segments).toEqual([{ event: 'confirmado' }, { event: 'gracias' }])
    expect(paymentAnnouncement({ id: 'V-1' }).segments).toEqual([{ event: 'confirmado' }, { event: 'gracias' }])
  })

  it('abono: importe abonado y saldo (o total si el paquete no trae esas locuciones), sin cambio ni agradecimiento', () => {
    expect(paymentAnnouncement({ id: 'A-1', paid: 10000, total: 25500, change: 500 }).segments).toEqual([
      { event: 'abono', amount: 10000, fallback: { event: 'pago', amount: 10000 } },
      { event: 'saldo', amount: 15500, fallback: { event: 'total', amount: 25500 } }
    ])
  })

  it('cobro incierto y rechazo', () => {
    expect(pendingAnnouncement('R1').segments).toEqual([{ event: 'incierto', fallback: { event: 'pendiente' } }])
    expect(rejectionAnnouncement('R1', true).segments).toEqual([{ event: 'rechazo' }, { event: 'alternativa' }])
    expect(rejectionAnnouncement('R1', false).segments).toEqual([{ event: 'rechazo' }])
  })
})
