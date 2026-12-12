import {
 arrangeLayout, colsForPx, DASHBOARD_COLS, findPlacement, type LayoutNode, layoutStats, rowsForPx, sizeModel, widgetSize
} from './dashboardLayout'

const overlaps = (a: LayoutNode, b: LayoutNode) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

const assertValid = (layout: LayoutNode[]) => {
  for (const node of layout) {
    expect(node.x).toBeGreaterThanOrEqual(0)
    expect(node.x + node.w).toBeLessThanOrEqual(DASHBOARD_COLS)
  }
  for (let i = 0; i < layout.length; i++) {
    for (let j = i + 1; j < layout.length; j++) { expect(overlaps(layout[i], layout[j])).toBe(false) }
  }
}

const byId = (layout: LayoutNode[], id: string) => layout.find(item => item.id === id) as LayoutNode

describe('conversión px ↔ celdas', () => {
  it('usa filas de 40px con margen de 28px y columnas de una grilla de 1200px', () => {
    expect(rowsForPx(230)).toBe(4)
    expect(rowsForPx(40)).toBe(1)
    expect(colsForPx(280)).toBe(4)
  })
})

describe('widgetSize', () => {
  it('usa el catálogo y un valor por defecto para widgets desconocidos', () => {
    expect(widgetSize('ChatStatistic')).toEqual({ w: 10, h: 7, minW: 7, maxW: 15 })
    expect(widgetSize('Desconocido')).toEqual({ w: 5, h: 4, minW: 3, maxW: 8 })
  })
})

describe('sizeModel', () => {
  it('lista de tarjetas: nunca más ancha que sus tarjetas en una fila', () => {
    const one = sizeModel('Devices', { contentPx: 230, cardCount: 1 }, 10)
    expect(one.maxW).toBe(4)
    expect(one.heightAt(4)).toBe(4)
    const three = sizeModel('Devices', { contentPx: 690, cardCount: 3 }, 4)
    expect(three.maxW).toBe(11)
    expect(three.heightAt(11)).toBeLessThan(three.heightAt(4))
  })

  it('contenido fijo: el alto sale de la medición y no del ancho', () => {
    const banner = sizeModel('DishStore', { contentPx: 90 }, 5)
    expect(banner.heightAt(5)).toBe(2)
    expect(banner.heightAt(7)).toBe(2)
  })

  it('contenido que fluye: más ancho, menos alto', () => {
    const chips = sizeModel('Categories', { contentPx: 300 }, 5)
    expect(chips.heightAt(10)).toBeLessThan(chips.heightAt(5))
  })
})

/** Height curve: natural px per width (columns) and widths that overflow horizontally. */
const curve = (px: Record<number, number>, overflowBelow = 0) => {
  const samples: Record<number, { px: number, overflow: boolean }> = {}
  for (let w = 1; w <= DASHBOARD_COLS; w++) {
    const known = Object.keys(px).map(Number).filter(k => k <= w).pop() ?? Number(Object.keys(px)[0])
    samples[w] = { px: px[known], overflow: w < overflowBelow }
  }
  return samples
}

// Mesas: header with stats and actions + a grid of table cards. Narrow widths break the text
// word by word and stack the cards in one column; from 12 columns it no longer gets shorter.
const tablesCurve = curve({ 1: 4000, 4: 2600, 6: 1700, 8: 1150, 10: 950, 12: 700 }, 5)

describe('sizeModel con la curva real de alto', () => {
  it('Mesas: ancho mínimo sin desborde, máximo donde deja de bajar y preferido en el codo de la curva', () => {
    const model = sizeModel('TableSeating', { contentPx: 1700, samples: tablesCurve }, 5)
    expect(model.minW).toBeGreaterThanOrEqual(6)
    expect(model.maxW).toBe(12)
    expect(model.prefW).toBe(12)
    expect(model.hiddenAt(6)).toBeGreaterThan(model.hiddenAt(12))
  })

  it('Dispositivos con una tarjeta: no crece más allá de la tarjeta', () => {
    const model = sizeModel('Devices', { contentPx: 230, cardCount: 1, samples: curve({ 1: 600, 4: 230 }, 4) }, 10)
    expect(model).toMatchObject({ minW: 4, prefW: 4, maxW: 4 })
    expect(model.heightAt(4)).toBe(4)
  })

  it('el contenido no se encoge por debajo de su min-content', () => {
    const model = sizeModel('Clients', { contentPx: 300, minContentPx: 500, samples: curve({ 1: 300 }) }, 5)
    expect(model.minW).toBe(colsForPx(500))
  })

  it('el desborde horizontal en anchos bajos sube el ancho mínimo', () => {
    const model = sizeModel('Clients', { contentPx: 300, samples: curve({ 1: 300 }, 7) }, 5)
    expect(model.minW).toBe(7)
  })

  it('gráficas (grow free): el desborde medido no sube el mínimo de la spec (sin trinquete)', () => {
    const model = sizeModel('ChatStatistic', { contentPx: 420, minContentPx: 900, samples: curve({ 1: 420 }, 10) }, 10)
    expect(model).toMatchObject({ minW: 7, prefW: 10, maxW: 15 })
  })

  it('si desborda en todos los anchos usa el modelo de la spec y no el ancho completo', () => {
    const model = sizeModel('Clients', { contentPx: 300, samples: curve({ 1: 300 }, DASHBOARD_COLS + 1) }, 5)
    expect(model).toMatchObject({ minW: 4, prefW: 5, maxW: 8 })
  })

  it('gráficas: el ancho extra sigue siendo útil aunque el alto no cambie', () => {
    const model = sizeModel('ChatStatistic', { contentPx: 420, samples: curve({ 1: 420 }) }, 10)
    expect(model.maxW).toBe(15)
    expect(model.prefW).toBe(10)
  })
})

describe('findPlacement', () => {
  it('en un dashboard vacío va arriba a la izquierda con su tamaño preferido', () => {
    expect(findPlacement([], 'SalesDay')).toEqual({ x: 0, y: 0, w: 5, h: 2 })
  })

  it('ocupa el hueco libre de una fila antes que ir al final', () => {
    const layout: LayoutNode[] = [
      { id: 'a', key: 'ChatStatistic', x: 0, y: 0, w: 10, h: 7 },
      { id: 'b', key: 'Reports', x: 0, y: 7, w: 15, h: 8 }
    ]
    expect(findPlacement(layout, 'SalesDay')).toEqual({ x: 10, y: 0, w: 5, h: 2 })
  })

  it('se estrecha hasta su mínimo para encajar en un hueco angosto', () => {
    const layout: LayoutNode[] = [
      { id: 'a', x: 0, y: 0, w: 11, h: 4 },
      { id: 'b', x: 0, y: 4, w: 15, h: 4 }
    ]
    expect(findPlacement(layout, 'SalesDay')).toMatchObject({ x: 11, y: 0, w: 4 })
  })

  it('no deja a su derecha una franja inútil', () => {
    const spot = findPlacement([{ id: 'a', x: 0, y: 0, w: 8, h: 2 }], 'SalesDay')
    const free = DASHBOARD_COLS - (spot.x + spot.w)
    expect(spot.y).toBe(0)
    expect(free === 0 || free >= 3).toBe(true)
  })

  it('sin hueco válido va debajo del último widget', () => {
    expect(findPlacement([{ id: 'a', x: 0, y: 0, w: 15, h: 3 }], 'Goal')).toEqual({ x: 0, y: 3, w: 5, h: 3 })
  })
})

describe('arrangeLayout', () => {
  const messy: LayoutNode[] = [
    { id: 'chart', key: 'ChatStatistic', x: 7, y: 20, w: 2, h: 2 },
    { id: 'welcome', key: 'DishStore', x: 0, y: 0, w: 15, h: 9 },
    { id: 'qr', key: 'QrCode', x: 3, y: 3, w: 9, h: 1 },
    { id: 'team', key: 'TeamStore', x: 0, y: 0, w: 2, h: 2 },
    { id: 'goal', key: 'Goal', x: 14, y: 40, w: 1, h: 12 },
    { id: 'devices', key: 'Devices', x: 0, y: 30, w: 15, h: 9 }
  ]

  it('reacomoda sin solapes ni salirse de la grilla', () => {
    assertValid(arrangeLayout(messy))
  })

  it('dispositivos con una sola tarjeta no queda más ancho ni más alto que su contenido', () => {
    const arranged = arrangeLayout(messy, DASHBOARD_COLS, { devices: { contentPx: 230, cardCount: 1 } })
    const devices = byId(arranged, 'devices')
    expect(devices.w).toBeLessThanOrEqual(4)
    expect(devices.h).toBe(4)
  })

  it('apila widgets bajos junto a uno alto en la misma fila', () => {
    const arranged = arrangeLayout([
      { id: 'chart', key: 'ChatStatistic', x: 0, y: 0, w: 10, h: 7 },
      { id: 'welcome', key: 'DishStore', x: 10, y: 0, w: 5, h: 2 },
      { id: 'sales', key: 'SalesDay', x: 10, y: 2, w: 5, h: 2 },
      { id: 'goal', key: 'Goal', x: 10, y: 4, w: 5, h: 3 }
    ])
    assertValid(arranged)
    expect(layoutStats(arranged).rows).toBe(7)
    expect(byId(arranged, 'welcome')).toMatchObject({ x: 10, y: 0 })
    expect(byId(arranged, 'goal')).toMatchObject({ x: 10, y: 4 })
  })

  it('Mesas recibe el ancho que su contenido necesita, no el mínimo', () => {
    const arranged = arrangeLayout([
      { id: 'welcome', key: 'DishStore', x: 0, y: 0, w: 5, h: 2 },
      { id: 'tables', key: 'TableSeating', x: 5, y: 0, w: 5, h: 9 },
      { id: 'devices', key: 'Devices', x: 10, y: 0, w: 5, h: 4 }
    ], DASHBOARD_COLS, {
      tables: { contentPx: 1700, samples: tablesCurve },
      devices: { contentPx: 230, cardCount: 1, samples: curve({ 1: 600, 4: 230 }, 4) }
    })
    assertValid(arranged)
    expect(byId(arranged, 'tables').w).toBeGreaterThanOrEqual(10)
    expect(byId(arranged, 'devices').w).toBeLessThanOrEqual(4)
  })

  it('no apila widgets consecutivos cuyos rangos de ancho no se cruzan', () => {
    // Ventas medida: [3,3]; Bienvenida: [4,7]. Juntos caben bajo el alto de QR, pero no comparten columna.
    const arranged = arrangeLayout([
      { id: 'sales', key: 'SalesDay', x: 0, y: 0, w: 3, h: 2 },
      { id: 'welcome', key: 'DishStore', x: 3, y: 0, w: 5, h: 2 },
      { id: 'qr', key: 'QrCode', x: 8, y: 0, w: 4, h: 5 }
    ], DASHBOARD_COLS, { sales: { contentPx: 90, samples: curve({ 1: 90 }) } })
    assertValid(arranged)
    expect(byId(arranged, 'welcome').y).toBe(byId(arranged, 'sales').y)
    expect(byId(arranged, 'qr').y).toBe(byId(arranged, 'sales').y)
  })

  it('ids repetidos: solo la primera instancia se reubica; las demás conservan sus coordenadas', () => {
    const arranged = arrangeLayout([
      { id: 'goal', key: 'Goal', x: 0, y: 0, w: 5, h: 3 },
      { id: 'goal', key: 'Goal', x: 5, y: 0, w: 5, h: 3 },
      { id: 'sales', key: 'SalesDay', x: 0, y: 10, w: 5, h: 2 }
    ])
    expect(arranged[1]).toMatchObject({ x: 5, y: 0, w: 5, h: 3 })
    expect(arranged[0]).not.toMatchObject({ x: arranged[1].x, y: arranged[1].y })
    expect(layoutStats(arranged).overlaps).toBe(0)
  })

  it('respeta el orden de lectura actual', () => {
    const arranged = arrangeLayout(messy)
    const order = [...arranged].sort((a, b) => (a.y - b.y) || (a.x - b.x)).map(item => item.id)
    expect(order.indexOf('team')).toBeLessThan(order.indexOf('chart'))
    expect(order.indexOf('chart')).toBeLessThan(order.indexOf('devices'))
  })

  it('un widget fijo conserva su lugar', () => {
    const arranged = arrangeLayout([...messy, { id: 'pinned', x: 0, y: 0, w: 5, h: 2, static: true }])
    expect(byId(arranged, 'pinned')).toMatchObject({ x: 0, y: 0, w: 5, h: 2 })
    assertValid(arranged)
  })

  it('mejora el aprovechamiento del espacio', () => {
    const arranged = arrangeLayout(messy)
    expect(layoutStats(arranged).usage).toBeGreaterThan(layoutStats(messy).usage)
    expect(layoutStats(arranged).overlaps).toBe(0)
  })
})

describe('layoutStats', () => {
  it('cuenta solapes y uso del espacio', () => {
    const stats = layoutStats([
      { id: 'a', x: 0, y: 0, w: 15, h: 2 },
      { id: 'b', x: 0, y: 1, w: 5, h: 2 }
    ])
    expect(stats).toMatchObject({ widgets: 2, rows: 3, overlaps: 1 })
  })
})
