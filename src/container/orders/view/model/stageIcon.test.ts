import { Icons } from 'pkg-components'

import {
 HINTS, LANE_ICON, stageIconOf 
} from './stageIcon'

describe('stageIconOf', () => {
  it('sugiere un icono por el significado del nombre, sin depender de mayúsculas ni tildes', () => {
    expect(stageIconOf('EN CAMINO')).toBe('IconDelivery')
    expect(stageIconOf('Empacado')).toBe('IconBox')
    expect(stageIconOf('En preparación')).toBe('IconDinner')
    expect(stageIconOf('ACEPTADA')).toBe('IconSuccess')
    expect(stageIconOf('Listos')).toBe('IconMiniCheck')
    expect(stageIconOf('ERROR')).toBe('IconWarning')
  })

  it('sin coincidencia devuelve null (el tablero muestra la inicial)', () => {
    expect(stageIconOf('Mesa VIP')).toBeNull()
  })
})

it('todo icono sugerido existe en el registro de pkg-components', () => {
  for (const name of [...HINTS.map(([, icon]) => icon), ...Object.values(LANE_ICON)]) {
    expect(Object.keys(Icons)).toContain(name)
  }
})
