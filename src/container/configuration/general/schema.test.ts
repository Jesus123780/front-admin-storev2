import { CASH_ROUNDING_OPTIONS, STORE_SETTINGS_DEFAULTS, STORE_SETTINGS_SECTIONS } from './schema'

describe('configuración general: redondeo de efectivo', () => {
  const field = STORE_SETTINGS_SECTIONS.find(section => section.id === 'cash')?.fields.find(item => item.key === 'cashRoundingDirection')

  it('se ofrece en Caja con los dos sentidos y a quién favorece cada uno', () => {
    expect(field).toMatchObject({ type: 'segmented', label: 'Redondeo de efectivo' })
    expect(field?.options).toEqual([
      { label: 'Hacia abajo · a favor del cliente', value: 'DOWN' },
      { label: 'Hacia arriba · a favor del comercio', value: 'UP' }
    ])
    expect(field?.options).toBe(CASH_ROUNDING_OPTIONS)
    expect(field?.description).toContain('El cajero lo confirma en cada venta y puede cambiarlo')
  })

  it('por defecto redondea hacia abajo (comportamiento anterior)', () => {
    expect(STORE_SETTINGS_DEFAULTS.cashRoundingDirection).toBe('DOWN')
  })
})
