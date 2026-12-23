import { MOBILE_WIDGET_SPECS, mobileSpecOf, planMobileWidgets } from './mobileWidgets'
import { COMPONENT_MAP } from './widgetCatalog'

jest.mock('next/dynamic', () => () => () => null)

const keysOf = (entries: Array<{ key: string }>) => entries.map((entry) => entry.key)

describe('planMobileWidgets', () => {
  it('cada widget del catálogo tiene comportamiento móvil declarado', () => {
    expect(Object.keys(COMPONENT_MAP).sort()).toEqual(Object.keys(MOBILE_WIDGET_SPECS).sort())
  })

  it('ordena por prioridad, no por las coordenadas de escritorio', () => {
    const plan = planMobileWidgets([
      { id: 'qr', key: 'QrCode', x: 0, y: 0 },
      { id: 'chart', key: 'ChatStatistic', x: 0, y: 9 },
      { id: 'goal', key: 'Goal', x: 6, y: 0 },
      { id: 'day', key: 'SalesDay', x: 9, y: 0 },
      { id: 'devices', key: 'Devices', x: 3, y: 0 }
    ])
    expect(keysOf(plan.primary)).toEqual(['SalesDay', 'Goal', 'ChatStatistic'])
    expect(keysOf(plan.secondary)).toEqual(['Devices', 'QrCode'])
  })

  it('empareja widgets de media columna y amplía el que queda solo', () => {
    const paired = planMobileWidgets([
      { id: 'day', key: 'SalesDay' },
      { id: 'goal', key: 'Goal' }
    ])
    expect(paired.primary.map((entry) => entry.span)).toEqual(['half', 'half'])

    const alone = planMobileWidgets([
      { id: 'goal', key: 'Goal' },
      { id: 'chart', key: 'ChatStatistic' }
    ])
    expect(alone.primary.map((entry) => entry.span)).toEqual(['full', 'full'])
  })

  it('un widget desconocido va a la sección secundaria y conserva el orden del usuario', () => {
    const plan = planMobileWidgets([
      { id: 'b', key: 'FutureWidget', x: 0, y: 4 },
      { id: 'a', key: 'FutureWidget', x: 0, y: 1 }
    ])
    expect(plan.primary).toHaveLength(0)
    expect(plan.secondary.map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(mobileSpecOf('FutureWidget').placement).toBe('secondary')
  })

  it('no modifica las coordenadas recibidas', () => {
    const source = [{ id: 'day', key: 'SalesDay', x: 4, y: 2 }]
    const plan = planMobileWidgets(source)
    expect(source).toEqual([{ id: 'day', key: 'SalesDay', x: 4, y: 2 }])
    expect(plan.primary[0]).toMatchObject({ x: 4, y: 2 })
  })
})
