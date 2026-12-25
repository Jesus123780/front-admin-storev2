import {
 documentStatus, fixLink, intentStatus, rangeStatus, remainingNumbers 
} from './presentation'

const doc = { environment: 'PRODUCTION' as const, contingency: false, reissuable: false }

describe('estado fiscal', () => {
  it('solo dice «validado» con aceptación en producción', () => {
    expect(documentStatus({ ...doc, status: 'ACCEPTED' }).label).toBe('Validado por la DIAN')
    const others = [
      documentStatus({ ...doc, status: 'ACCEPTED', environment: 'TEST' }), documentStatus({ ...doc, status: 'UNCERTAIN' }), documentStatus({ ...doc, status: 'READY' }),
      documentStatus({ ...doc, status: 'READY', contingency: true }), documentStatus({ ...doc, status: 'SENDING' }), documentStatus({ ...doc, status: 'REJECTED' })
    ]
    for (const view of others) {expect(view.label).not.toMatch(/validado/i)}
  })
  it('sin respuesta no es éxito ni fallo; un número en conflicto sí pide revisión', () => {
    expect(documentStatus({ ...doc, status: 'UNCERTAIN' }).tone).toBe('submitted')
    expect(documentStatus({ ...doc, status: 'UNCERTAIN', reissuable: true }).tone).toBe('review')
  })
  it('distingue lo que espera sola de lo que alguien debe corregir', () => {
    expect(intentStatus({ status: 'BLOCKED', sourceKind: 'SALE', reasons: [] }).label).toBe('Necesita corrección')
    expect(intentStatus({ status: 'PENDING', sourceKind: 'SALE', reasons: [{ code: 'NOT_ENABLED', message: '', rule: null }] }).label).toBe('En espera')
    expect(intentStatus({ status: 'PENDING', sourceKind: 'REFUND', reasons: [] }).help).toMatch(/automáticamente/)
  })
  it('enlaza solo lo que se puede corregir', () => {
    expect(fixLink('NO_RANGE')?.href).toBe('/configuration/electronic-invoicing')
    expect(fixLink('CUSTOMER_EMAIL')?.href).toBe('/clients/active')
    expect(fixLink('NO_TAX_BREAKDOWN')).toBeNull()
  })
})

describe('numeración', () => {
  const range = { active: true, alerts: [], validFrom: '2026-01-01' }
  it('prioriza lo que impide expedir', () => {
    expect(rangeStatus({ ...range, alerts: ['EXPIRING', 'EXHAUSTED'] }, '2026-02-01').label).toBe('Agotado')
    expect(rangeStatus({ ...range, active: false, alerts: ['LOW'] }, '2026-02-01').label).toBe('Cerrado')
    expect(rangeStatus({ ...range, validFrom: '2026-03-01' }, '2026-02-01').label).toBe('Aún no vigente')
    expect(rangeStatus(range, '2026-02-01').label).toBe('Vigente')
  })
  it('cuenta los números que quedan, incluido el último', () => {
    expect(remainingNumbers({ nextNumber: '10', toNumber: '10' })).toBe('1')
    expect(remainingNumbers({ nextNumber: '11', toNumber: '10' })).toBe('0')
  })
})
