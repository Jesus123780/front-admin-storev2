import {
 type Box, collides, corners, penetration, rotateGroup, slide 
} from './collision'

const box = (x: number, z: number, hw = 0.5, hd = 0.5, angle = 0): Box => ({ x, z, hw, hd, angle })

describe('motor de colisiones 2D', () => {
  it('esquinas de una caja girada 90° intercambian ancho y fondo', () => {
    const points = corners(box(0, 0, 1, 0.25, Math.PI / 2))
    expect(Math.max(...points.map(p => Math.abs(p.x)))).toBeCloseTo(0.25)
    expect(Math.max(...points.map(p => Math.abs(p.z)))).toBeCloseTo(1)
  })

  it('detecta solapes (también girados) y da el empuje mínimo', () => {
    expect(penetration(box(0, 0), box(2, 0))).toBeNull()
    const push = penetration(box(0.8, 0), box(0, 0))
    expect(push?.x).toBeCloseTo(0.2)
    expect(push?.z).toBeCloseTo(0)
    // A 45° diamond touching a square corner-to-side.
    expect(penetration(box(1.1, 0, 0.5, 0.5, Math.PI / 4), box(0, 0))).not.toBeNull()
    expect(penetration(box(1.25, 0, 0.5, 0.5, Math.PI / 4), box(0, 0))).toBeNull()
  })

  it('arrastrar contra una mesa la detiene en el contacto (no la atraviesa)', () => {
    const moved = slide([box(-3, 0)], { x: 6, z: 0 }, [box(0, 0)])
    expect(-3 + moved.x).toBeLessThanOrEqual(-1 + 1e-3)
    expect(-3 + moved.x).toBeGreaterThan(-1.2)
  })

  it('arrastre diagonal: se desliza a lo largo del obstáculo', () => {
    const moved = slide([box(-2, -0.2)], { x: 3, z: 2 }, [box(0, 0, 0.5, 3)])
    // Blocked in x by the wall-like table, but keeps going in z.
    expect(-2 + moved.x).toBeLessThanOrEqual(-1 + 1e-3)
    expect(moved.z).toBeGreaterThan(1.5)
  })

  it('un movimiento rápido no atraviesa piezas delgadas (sin túnel)', () => {
    const moved = slide([box(-3, 0, 0.2, 0.2)], { x: 10, z: 0 }, [box(0, 0, 0.05, 1)])
    expect(-3 + moved.x).toBeLessThan(0)
  })

  it('no sale del salón', () => {
    const moved = slide([box(0, 0)], { x: 20, z: 0 }, [], { minX: -5, maxX: 5, minZ: -5, maxZ: 5 })
    expect(moved.x).toBeCloseTo(4.5, 2)
  })

  it('un grupo (mesa + sillas) choca por cualquiera de sus piezas', () => {
    const group = [box(0, 0), box(0, 1.2, 0.25, 0.25)]
    expect(collides(group, [box(0, 1.8, 0.5, 0.5)])).toBe(true)
    expect(collides(group, [box(0, 2, 0.5, 0.5)])).toBe(false)
    const moved = slide(group, { x: 0, z: 3 }, [box(0, 3, 0.5, 0.5)])
    expect(1.2 + moved.z + 0.25).toBeLessThanOrEqual(2.5 + 1e-3)
  })

  it('girar se rechaza si choca y se permite si hay espacio', () => {
    const long = [box(0, 0, 1.5, 0.3)]
    expect(rotateGroup(long, { x: 0, z: 0 }, Math.PI / 2, [box(0, 1.2)])).toBeNull()
    const rotated = rotateGroup(long, { x: 0, z: 0 }, Math.PI / 2, [box(3, 0)])
    expect(rotated?.[0].angle).toBeCloseTo(Math.PI / 2)
  })

  it('un salto largo en un solo movimiento rodea esquinas deslizándose por un eje', () => {
    // Obstacle in the way of a diagonal jump: x is blocked part of the way, z keeps going.
    const moved = slide([box(-3, -3)], { x: 6, z: 6 }, [box(0, -1, 0.5, 0.5)])
    expect(moved.x + moved.z).toBeGreaterThan(9)
    expect(collides([box(-3 + moved.x, -3 + moved.z)], [box(0, -1, 0.5, 0.5)])).toBe(false)
  })
})
