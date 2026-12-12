import { formatCivilDate, taxRateAlertNotices } from './taxRateAlerts'

jest.mock('@apollo/client', () => ({ gql: (strings: TemplateStringsArray) => strings.join('') }))

const bag = (alert: string | null, alertUntil: string | null = '2026-12-31') => ({ code: 'INC_BOLSA', label: 'Impuesto a la bolsa plástica', alert, alertUntil })

describe('avisos de tarifas (C6)', () => {
  it('formatea la fecha civil sin desplazarla por la zona horaria', () => {
    expect(formatCivilDate('2026-12-31')).toBe('31 de diciembre de 2026')
    expect(formatCivilDate('2027-01-01')).toBe('1 de enero de 2027')
    expect(formatCivilDate('31/12/2026')).toBeNull()
    expect(formatCivilDate(null)).toBeNull()
  })

  it('sin avisos no hay mensajes', () => {
    expect(taxRateAlertNotices([bag(null), { code: 'IVA_19', label: 'IVA 19%' }])).toEqual([])
    expect(taxRateAlertNotices(null)).toEqual([])
  })

  it('certificación por vencer: explica que se sigue cobrando la tarifa actual', () => {
    expect(taxRateAlertNotices([bag('RENEWAL_DUE')])).toEqual([
      'La tarifa de «Impuesto a la bolsa plástica» está certificada hasta el 31 de diciembre de 2026. Cuando se publique la siguiente, actualiza la aplicación; mientras tanto se sigue cobrando la tarifa actual.'
    ])
  })

  it('certificación vencida, vigencia por terminar y sin tarifa: cada una con su mensaje', () => {
    expect(taxRateAlertNotices([bag('STALE')])[0]).toContain('se sigue cobrando la tarifa anterior')
    expect(taxRateAlertNotices([bag('EXPIRING')])[0]).toContain('deja de regir el 31 de diciembre de 2026')
    expect(taxRateAlertNotices([bag('EXPIRED')])[0]).toContain('no tiene tarifa vigente desde el 31 de diciembre de 2026')
    expect(taxRateAlertNotices([bag('EXPIRED', null)])[0]).toContain('no tiene tarifa vigente:')
  })

  it('un valor desconocido no genera aviso', () => {
    expect(taxRateAlertNotices([bag('OTRO')])).toEqual([])
  })
})
