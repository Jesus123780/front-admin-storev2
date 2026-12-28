import { USER_PREFERENCES_DEFAULTS, USER_PREFERENCES_SECTIONS } from '../profile/schema'
import {
  CASH_ROUNDING_OPTIONS, STORE_SETTINGS_DEFAULTS, STORE_SETTINGS_SECTIONS
} from './schema'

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

describe('configuración general: solo ajustes que hacen algo', () => {
  const RETIRED = ['cashRequireOpening', 'cashBlindClose', 'cashMaxDifference', 'autoAcceptOrders', 'defaultPrepTimeMinutes', 'orderCancelWindowMinutes', 'trackStockMovements', 'tablePageSize', 'confirmBeforeDelete', 'currency']

  it('no ofrece los ajustes sin efecto ni la moneda, y ninguna sección queda vacía', () => {
    for (const [sections, defaults] of [[STORE_SETTINGS_SECTIONS, STORE_SETTINGS_DEFAULTS], [USER_PREFERENCES_SECTIONS, USER_PREFERENCES_DEFAULTS]] as const) {
      const keys = [...sections.flatMap(section => section.fields.map(field => field.key)), ...Object.keys(defaults)]
      expect(keys.filter(key => RETIRED.includes(key))).toEqual([])
      expect(sections.filter(section => section.fields.length === 0)).toEqual([])
    }
  })

  it('Caja dice dónde se definen apertura, arqueo ciego y tolerancia', () => {
    expect(STORE_SETTINGS_SECTIONS.find(section => section.id === 'cash')).toMatchObject({
      description: 'La base de apertura, el arqueo ciego y la tolerancia del cierre se definen en cada caja.', descriptionLink: { href: '/finance/cash' }
    })
  })
})
