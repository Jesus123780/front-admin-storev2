/**
 * 2D collision engine for the floor plan (top view, x/z in meters, angles in radians).
 * Furniture is a set of oriented rectangles (OBB). Overlaps are detected with the
 * separating axis theorem; a drag advances in small steps and, on contact, the piece
 * is pushed out along the minimum translation vector so it slides along obstacles
 * instead of passing through them or tunneling across thin pieces.
 */
export interface Box {
  x: number
  z: number
  /** Half width (local x) and half depth (local z). */
  hw: number
  hd: number
  angle: number
}
export interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Vec { x: number; z: number }

const EPSILON = 1e-6

/**
 * Corners of a box in world coordinates.
 * @param box - Box.
 * @returns Four corners.
 */
export const corners = (box: Box): Vec[] => {
  const cos = Math.cos(box.angle)
  const sin = Math.sin(box.angle)

  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const lx = sx * box.hw
    const lz = sz * box.hd

    // Rotation about the vertical axis (three.js y-rotation in the x/z plane).
    return { x: box.x + lx * cos + lz * sin, z: box.z - lx * sin + lz * cos }
  })
}

const axesOf = (box: Box): Vec[] => [
  { x: Math.cos(box.angle), z: -Math.sin(box.angle) },
  { x: Math.sin(box.angle), z: Math.cos(box.angle) }
]

const project = (points: Vec[], axis: Vec): [number, number] => {
  let min = Infinity
  let max = -Infinity
  for (const point of points) {
    const value = point.x * axis.x + point.z * axis.z
    if (value < min) {min = value}
    if (value > max) {max = value}
  }

  return [min, max]
}

/**
 * Minimum translation that moves `a` out of `b` (null when they do not overlap).
 * @param a - Moving box.
 * @param b - Obstacle.
 * @returns Push vector for `a`, or null.
 */
export const penetration = (a: Box, b: Box): Vec | null => {
  const pa = corners(a)
  const pb = corners(b)
  let best: Vec | null = null
  let depth = Infinity
  for (const axis of [...axesOf(a), ...axesOf(b)]) {
    const [minA, maxA] = project(pa, axis)
    const [minB, maxB] = project(pb, axis)
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB)
    if (overlap <= EPSILON) {return null}
    if (overlap < depth) {
      depth = overlap
      // Push `a` away from `b` along this axis.
      const direction = (a.x - b.x) * axis.x + (a.z - b.z) * axis.z >= 0 ? 1 : -1
      best = { x: axis.x * overlap * direction, z: axis.z * overlap * direction }
    }
  }

  return best
}

/**
 * Whether any box of `group` overlaps any obstacle.
 * @param group - Moving pieces.
 * @param obstacles - Fixed pieces.
 * @returns True on contact.
 */
export const collides = (group: readonly Box[], obstacles: readonly Box[]): boolean =>
  group.some(piece => obstacles.some(obstacle => penetration(piece, obstacle) !== null))

const shift = (group: readonly Box[], dx: number, dz: number): Box[] => group.map(piece => ({ ...piece, x: piece.x + dx, z: piece.z + dz }))

/**
 * Translation that keeps the group inside the room.
 * @param group - Pieces.
 * @param bounds - Room.
 * @returns Correction.
 */
const insideBounds = (group: readonly Box[], bounds: Bounds): Vec => {
  let dx = 0
  let dz = 0
  for (const piece of group) {
    for (const corner of corners(piece)) {
      if (corner.x + dx < bounds.minX) {dx = bounds.minX - corner.x}
      if (corner.x + dx > bounds.maxX) {dx = bounds.maxX - corner.x}
      if (corner.z + dz < bounds.minZ) {dz = bounds.minZ - corner.z}
      if (corner.z + dz > bounds.maxZ) {dz = bounds.maxZ - corner.z}
    }
  }

  return { x: dx, z: dz }
}

/**
 * Moves a rigid group (a table with its chairs, or one chair) towards a target offset,
 * sliding along obstacles and walls. Never ends overlapping: if a step cannot be
 * resolved, the group stops at the last free position.
 * @param group - Pieces at their current position.
 * @param delta - Desired translation.
 * @param obstacles - Other furniture.
 * @param bounds - Room limits.
 * @returns Translation actually applied.
 */
export const slide = (group: readonly Box[], delta: Vec, obstacles: readonly Box[], bounds: Bounds | null = null): Vec => {
  const distance = Math.hypot(delta.x, delta.z)
  // Steps shorter than the thinnest piece (chair legs aside, ~0.4 m): no tunneling.
  const steps = Math.max(1, Math.ceil(distance / 0.08))
  const free = (offset: Vec): boolean => {
    const moved = shift(group, offset.x, offset.z)
    if (collides(moved, obstacles)) {return false}
    if (!bounds) {return true}
    const wall = insideBounds(moved, bounds)

    return Math.abs(wall.x) <= EPSILON && Math.abs(wall.z) <= EPSILON
  }
  let applied: Vec = { x: 0, z: 0 }
  for (let step = 0; step < steps; step++) {
    let next = { x: applied.x + delta.x / steps, z: applied.z + delta.z / steps }
    for (let iteration = 0; iteration < 6; iteration++) {
      const moved = shift(group, next.x, next.z)
      let push: Vec | null = null
      for (const piece of moved) {
        for (const obstacle of obstacles) {
          const p = penetration(piece, obstacle)
          if (p && (!push || Math.hypot(p.x, p.z) > Math.hypot(push.x, push.z))) {push = p}
        }
      }
      if (bounds) {
        const wall = insideBounds(moved, bounds)
        if (wall.x !== 0 || wall.z !== 0) {push = push ? { x: push.x + wall.x, z: push.z + wall.z } : wall}
      }
      if (!push) {break}
      next = { x: next.x + push.x * 1.001, z: next.z + push.z * 1.001 }
    }
    if (free(next)) { applied = next; continue }
    // Corner or tight gap: try each axis alone so the piece keeps sliding along the wall.
    const alongX = { x: applied.x + delta.x / steps, z: applied.z }
    const alongZ = { x: applied.x, z: applied.z + delta.z / steps }
    if (Math.abs(delta.x) >= Math.abs(delta.z) ? free(alongX) : free(alongZ)) { applied = Math.abs(delta.x) >= Math.abs(delta.z) ? alongX : alongZ; continue }
    if (Math.abs(delta.x) >= Math.abs(delta.z) ? free(alongZ) : free(alongX)) { applied = Math.abs(delta.x) >= Math.abs(delta.z) ? alongZ : alongX; continue }
    break
  }

  return applied
}

/**
 * Rotates a group about a pivot (rigid). Returns null if the result would overlap
 * something or leave the room (the rotation is then refused).
 * @param group - Pieces.
 * @param pivot - Rotation center.
 * @param delta - Angle to add.
 * @param obstacles - Other furniture.
 * @param bounds - Room.
 * @returns Rotated pieces, or null.
 */
export const rotateGroup = (group: readonly Box[], pivot: Vec, delta: number, obstacles: readonly Box[], bounds: Bounds | null = null): Box[] | null => {
  const cos = Math.cos(delta)
  const sin = Math.sin(delta)
  const rotated = group.map(piece => {
    const dx = piece.x - pivot.x
    const dz = piece.z - pivot.z

    return { ...piece, x: pivot.x + dx * cos + dz * sin, z: pivot.z - dx * sin + dz * cos, angle: piece.angle + delta }
  })
  if (collides(rotated, obstacles)) {return null}
  if (bounds) {
    const wall = insideBounds(rotated, bounds)
    if (Math.abs(wall.x) > EPSILON || Math.abs(wall.z) > EPSILON) {return null}
  }

  return rotated
}
