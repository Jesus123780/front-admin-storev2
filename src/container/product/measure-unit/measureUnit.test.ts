import {
 MEASURE_UNIT_OPTIONS, measureUnitOption, measureUnitsFor, toMeasureUnit 
} from './measureUnit'

const order = (category?: string | null) => measureUnitsFor(category).map(option => option.value)

describe('unidad de medida', () => {
  it.each([null, undefined, '', 'STONE'])('es opcional: sin elegir (%s) queda vacía', value => {
    expect(toMeasureUnit(value)).toBeNull()
    expect(measureUnitOption(value)).toBeNull()
  })

  it('pone primero las habituales del comercio', () => {
    expect(order('Carnicería').slice(0, 3)).toEqual(['POUND', 'KILOGRAM', 'GRAM'])
    expect(order('Ferretería').slice(0, 2)).toEqual(['UNIT', 'METER'])
    expect(order('Barbería')[0]).toBe('UNIT')
    expect(order(null)).toEqual(MEASURE_UNIT_OPTIONS.map(option => option.value))
  })

  it.each(['Carnicería', 'Joyería', 'Zapatería'])('no oculta ninguna en %s', category => {
    expect([...order(category)].sort()).toEqual(MEASURE_UNIT_OPTIONS.map(option => option.value).sort())
  })
  it('cada unidad de la lista tiene su abreviatura en carrito, mesas y tarjetas', () => {
    const { measureUnitInfo } = jest.requireActual('pkg-components/utils/measureUnit') as { measureUnitInfo: (unit: string) => unknown }
    expect(MEASURE_UNIT_OPTIONS.filter(option => measureUnitInfo(option.value) === null)).toEqual([])
  })
})
