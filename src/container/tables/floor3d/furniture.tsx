'use client'
/* eslint-disable react/no-unknown-property -- React Three Fiber JSX: three.js props (args, position, castShadow…), not DOM attributes. */

import { RoundedBox } from '@react-three/drei'
import { memo } from 'react'
import {
 DoubleSide, Quaternion, Vector3 
} from 'three'

/** Palette taken from the reference photo: caramel leather, light oak, dark steel. */
export const LEATHER = '#c7773a'
export const OAK = '#c9a27a'
export const STEEL = '#2b2b2e'
export const TOP_LIGHT = '#f4f2ee'
export const TOP_DARK = '#3a3b3e'
export const TABLE_HEIGHT = 0.75
export const SEAT_HEIGHT = 0.45

const Y = new Vector3(0, 1, 0)
type V3 = [number, number, number]

/**
 * A round bar between two points (legs, tubes, stems).
 * @param root0 - Props.
 * @param root0.from - Start.
 * @param root0.to - End.
 * @param root0.radius - Radius.
 * @param root0.color - Color.
 * @param root0.metal - Metallic finish.
 * @param root0.shadow - Casts a shadow (only thick pieces).
 * @returns Bar.
 */
export const Bar = ({ from, to, radius, color, metal = false, shadow = false }: { from: V3; to: V3; radius: number; color: string; metal?: boolean; shadow?: boolean }) => {
  const start = new Vector3(...from)
  const end = new Vector3(...to)
  const direction = end.clone().sub(start)
  const length = direction.length()
  const quaternion = new Quaternion().setFromUnitVectors(Y, direction.normalize())

  return (
    // Thin tubes cast no shadow (hardly visible, expensive with many chairs).
    <mesh castShadow={shadow} position={start.add(end).multiplyScalar(0.5)} quaternion={quaternion}>
      <cylinderGeometry args={[radius, radius, length, 6]} />
      <meshStandardMaterial color={color} metalness={metal ? 0.75 : 0} roughness={metal ? 0.3 : 0.65} />
    </mesh>
  )
}

/**
 * Leather tub armchair on a steel sled base. Local front is +z.
 * @param root0 - Props.
 * @param root0.dimmed - Inactive table (translucent).
 * @param root0.highlight - Selected/dragged in the editor.
 * @returns Chair (at the origin).
 */
export const ArmChair = memo(({ dimmed = false, highlight = false }: { dimmed?: boolean; highlight?: boolean }) => {
  const leather = (
    <meshStandardMaterial
      color={LEATHER}
      emissive={highlight ? '#ff8a3d' : '#000000'}
      emissiveIntensity={highlight ? 0.35 : 0}
      opacity={dimmed ? 0.45 : 1}
      roughness={0.42}
      side={DoubleSide}
      transparent={dimmed}
    />
  )
  const sled = (x: number) => (
    <group key={x}>
      <Bar color={STEEL} from={[x, 0.01, -0.2]} metal radius={0.008} to={[x, 0.01, 0.22]} />
      <Bar color={STEEL} from={[x, 0.01, 0.22]} metal radius={0.008} to={[x, SEAT_HEIGHT - 0.05, 0.2]} />
      <Bar color={STEEL} from={[x, 0.01, -0.2]} metal radius={0.008} to={[x, SEAT_HEIGHT - 0.05, -0.18]} />
    </group>
  )

  return (
    <group>
      <RoundedBox args={[0.5, 0.09, 0.46]} castShadow position={[0, SEAT_HEIGHT, 0.01]} radius={0.035} receiveShadow smoothness={4}>{leather}</RoundedBox>
      <mesh castShadow position={[0, SEAT_HEIGHT + 0.16, 0]}>
        <cylinderGeometry args={[0.27, 0.25, 0.32, 40, 1, true, 0.38 * Math.PI, 1.24 * Math.PI]} />
        {leather}
      </mesh>
      {/* Torus arc a ∈ [0, 1.24π] laid flat (x=cos a, z=sin a), turned to span the shell (θ ∈ [0.38π, 1.62π] ⇒ a = π/2 − θ). */}
      <group position={[0, SEAT_HEIGHT + 0.32, 0]} rotation={[0, 1.12 * Math.PI, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.26, 0.018, 8, 40, 1.24 * Math.PI]} />
          {leather}
        </mesh>
      </group>
      {sled(-0.2)}
      {sled(0.2)}
      <Bar color={STEEL} from={[-0.2, SEAT_HEIGHT - 0.05, -0.18]} metal radius={0.008} to={[0.2, SEAT_HEIGHT - 0.05, -0.18]} />
    </group>
  )
})
ArmChair.displayName = 'ArmChair'

/**
 * Upholstered bench with a dark steel frame. Local front is +z.
 * @param root0 - Props.
 * @param root0.length - Length.
 * @param root0.dimmed - Inactive table.
 * @returns Bench (centered at the origin).
 */
export const Bench = memo(({ length, dimmed = false }: { length: number; dimmed?: boolean }) => {
  const leather = <meshStandardMaterial color={LEATHER} opacity={dimmed ? 0.45 : 1} roughness={0.42} transparent={dimmed} />
  const steel = <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.45} />
  const half = length / 2

  return (
    <group>
      <RoundedBox args={[length, 0.12, 0.48]} castShadow position={[0, SEAT_HEIGHT, 0]} radius={0.05} receiveShadow smoothness={4}>{leather}</RoundedBox>
      <RoundedBox args={[length, 0.3, 0.12]} castShadow position={[0, SEAT_HEIGHT + 0.36, -0.2]} radius={0.05} smoothness={4}>{leather}</RoundedBox>
      {[-half + 0.03, half - 0.03].map(x => (
        <group key={x}>
          <mesh castShadow position={[x, (SEAT_HEIGHT + 0.5) / 2, -0.22]}><boxGeometry args={[0.04, SEAT_HEIGHT + 0.5, 0.04]} />{steel}</mesh>
          <mesh castShadow position={[x, SEAT_HEIGHT / 2, 0.2]}><boxGeometry args={[0.04, SEAT_HEIGHT, 0.04]} />{steel}</mesh>
          <mesh position={[x, 0.02, 0]}><boxGeometry args={[0.04, 0.04, 0.46]} />{steel}</mesh>
        </group>
      ))}
      <mesh position={[0, 0.12, -0.22]}><boxGeometry args={[length - 0.06, 0.04, 0.04]} />{steel}</mesh>
    </group>
  )
})
Bench.displayName = 'Bench'

/**
 * Café table: smooth top on splayed oak legs (two A-frames on long tables).
 * @param root0 - Props.
 * @param root0.kind - square | rect.
 * @param root0.width - Top length.
 * @param root0.depth - Top depth.
 * @param root0.dimmed - Inactive.
 * @param root0.highlight - Selected in the editor.
 * @returns Table (centered at the origin).
 */
export const CafeTableModel = memo(({ kind, width, depth, dimmed = false, highlight = false }: { kind: 'square' | 'rect'; width: number; depth: number; dimmed?: boolean; highlight?: boolean }) => {
  const halfW = width / 2
  const halfD = depth / 2
  const frames = kind === 'rect' ? [-halfW + 0.25, halfW - 0.25] : [0]

  return (
    <group>
      <RoundedBox args={[width, 0.035, depth]} castShadow position={[0, TABLE_HEIGHT, 0]} radius={0.012} receiveShadow smoothness={2}>
        <meshStandardMaterial
          color={kind === 'rect' ? TOP_LIGHT : TOP_DARK}
          emissive={highlight ? '#ff8a3d' : '#000000'}
          emissiveIntensity={highlight ? 0.25 : 0}
          opacity={dimmed ? 0.5 : 1}
          roughness={0.35}
          transparent={dimmed}
        />
      </RoundedBox>
      {frames.map(fx => [-1, 1].flatMap(sx => [-1, 1].map(sz => (
        <Bar
          color={OAK}
          from={[fx + sx * 0.05, TABLE_HEIGHT - 0.02, sz * 0.05]}
          key={`${fx}${sx}${sz}`}
          radius={0.028}
          shadow
          to={[fx + sx * (kind === 'rect' ? 0.28 : halfW - 0.05), 0, sz * (halfD - 0.08)]}
        />
      ))))}
    </group>
  )
})
CafeTableModel.displayName = 'CafeTableModel'

/**
 * Empty place setting: plate, napkin and (unless a drink is served) an empty glass.
 * @param root0 - Props.
 * @param root0.withGlass - Draw the empty glass.
 * @returns Setting (on the table top, facing +z).
 */
export const PlaceSetting = ({ withGlass }: { withGlass: boolean }) => (
  <group>
    <mesh receiveShadow><cylinderGeometry args={[0.13, 0.12, 0.012, 32]} /><meshStandardMaterial color='#f3e3cf' roughness={0.35} /></mesh>
    <mesh position={[0.17, 0.005, 0.02]}><boxGeometry args={[0.05, 0.015, 0.16]} /><meshStandardMaterial color='#b9b9bd' roughness={0.9} /></mesh>
    {withGlass && (
      <mesh position={[-0.13, 0.05, -0.12]}>
        <cylinderGeometry args={[0.032, 0.028, 0.1, 20, 1, true]} />
        <meshPhysicalMaterial color='#ffffff' opacity={0.35} roughness={0.05} side={DoubleSide} transmission={0.6} transparent />
      </mesh>
    )}
  </group>
)

/** Bud vase with a flower (table center). */
export const BudVase = () => (
  <group position={[0, TABLE_HEIGHT + 0.02, 0]}>
    <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.012, 0.014, 0.14, 12]} /><meshPhysicalMaterial color='#3c6b4a' opacity={0.6} roughness={0.1} transparent /></mesh>
    <Bar color='#4e7d3a' from={[0, 0.1, 0]} radius={0.003} to={[0.01, 0.36, 0]} />
    <mesh position={[0.01, 0.39, 0]}><sphereGeometry args={[0.022, 12, 12]} /><meshStandardMaterial color='#c9a3d9' roughness={0.8} /></mesh>
  </group>
)

/**
 * Order ticket (comanda) of an open tab: a paper slip with printed lines and a clip.
 * Neutral on purpose: it represents any kind of product.
 * @param root0 - Props.
 * @param root0.lines - Printed lines to draw (1–6).
 * @returns Ticket lying on the table.
 */
export const OrderTicket = ({ lines }: { lines: number }) => (
  <group rotation={[0, -0.35, 0]}>
    <mesh castShadow position={[0, 0.004, 0]} receiveShadow>
      <boxGeometry args={[0.1, 0.004, 0.16]} />
      <meshStandardMaterial color='#fbfaf6' roughness={0.9} />
    </mesh>
    {Array.from({ length: Math.max(1, lines) }, (_, index) => (
      <mesh key={index} position={[-0.005 + (index % 2) * 0.008, 0.0065, -0.055 + index * 0.02]}>
        <boxGeometry args={[0.065 - (index % 2) * 0.016, 0.001, 0.006]} />
        <meshStandardMaterial color='#9a9aa0' roughness={1} />
      </mesh>
    ))}
    <mesh position={[0, 0.012, -0.074]}>
      <boxGeometry args={[0.04, 0.012, 0.012]} />
      <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.35} />
    </mesh>
  </group>
)
