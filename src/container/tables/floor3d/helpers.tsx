'use client'
/* eslint-disable react/no-unknown-property -- React Three Fiber JSX: three.js props (args, position, castShadow…), not DOM attributes. */

import {
 extend, type ThreeElements, useFrame, useThree
} from '@react-three/fiber'
import {
 type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState
} from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
 type Camera, type Group, Vector3
} from 'three'
import { OrbitControls as ThreeOrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** The camera moves before the labels are placed, without taking over the render (only positive priorities do). */
const BEFORE_LABELS = -1

const RoundedGeometry = extend(RoundedBoxGeometry)

/**
 * Box with rounded edges.
 * @param root0 - Mesh props plus the box ones.
 * @param root0.args - Width, height and depth.
 * @param root0.radius - Edge radius.
 * @param root0.smoothness - Segments per rounded edge.
 * @param root0.children - Material.
 * @returns Mesh.
 */
export const RoundedBox = ({ args: [width, height, depth], radius, smoothness, children, ...mesh }: Omit<ThreeElements['mesh'], 'args'> & {
  args: [number, number, number]
  radius: number
  smoothness: number
}) => (
  <mesh {...mesh}>
    <RoundedGeometry args={[width, height, depth, smoothness, radius]} />
    {children}
  </mesh>
)

interface OrbitControlsProps {
  dampingFactor: number
  enablePan: boolean
  enableRotate: boolean
  maxDistance: number
  maxPolarAngle: number
  minDistance: number
}

/**
 * Camera orbit, pan and zoom with inertia. Published as the scene's `controls`, so a drag can pause it.
 * @param props - three.js OrbitControls settings.
 * @returns Nothing visible.
 */
export const OrbitControls = (props: OrbitControlsProps) => {
  const camera = useThree(state => state.camera)
  const canvas = useThree(state => state.gl.domElement)
  const source = useThree(state => state.events.connected) as HTMLElement | undefined
  const invalidate = useThree(state => state.invalidate)
  const set = useThree(state => state.set)
  const get = useThree(state => state.get)
  // Same element as the scene events: those listen first and can pause the camera on pointer down.
  const element = source ?? canvas
  const controls = useMemo(() => new ThreeOrbitControls(camera), [camera])

  useEffect(() => {
    const redraw = () => { invalidate() }
    controls.connect(element)
    controls.addEventListener('change', redraw)
    const previous = get().controls
    set({ controls })

    return () => {
      controls.removeEventListener('change', redraw)
      controls.dispose()
      if (get().controls === controls) {set({ controls: previous })}
    }
  }, [controls, element, get, invalidate, set])

  useEffect(() => {
    Object.assign(controls, props, { enableDamping: true })
    invalidate()
  })

  // Inertia: each update that still moves the camera asks for one more frame.
  useFrame(() => { if (controls.enabled) {controls.update()} }, BEFORE_LABELS)

  return null
}

const world = new Vector3()

/**
 * Where a point of the scene falls on the canvas.
 * @param point - World position (overwritten).
 * @param camera - Scene camera.
 * @param size - Canvas size.
 * @param size.width - Width in CSS px.
 * @param size.height - Height in CSS px.
 * @returns CSS px from the top-left corner; null when it is behind the camera or too far.
 */
export const toScreen = (point: Vector3, camera: Camera, size: { width: number; height: number }): { x: number; y: number } | null => {
  point.project(camera)
  if (point.z > 1) {return null}

  return { x: (point.x + 1) * size.width / 2, y: (1 - point.y) * size.height / 2 }
}

interface LabelProps {
  children: ReactNode
  position: [number, number, number]
  style?: CSSProperties
  /** Labels closer to the camera cover the others, up to this level. */
  maxZIndex: number
}

/**
 * HTML label centered over a point of the scene. It has its own DOM root because the scene is not rendered by react-dom.
 * @param root0 - Props.
 * @param root0.children - Label content (no React context reaches it).
 * @param root0.position - Point, relative to the parent.
 * @param root0.style - Style of the box.
 * @param root0.maxZIndex - Highest stacking level.
 * @returns Anchor of the label.
 */
export const Label = ({ children, position, style, maxZIndex }: LabelProps) => {
  const anchor = useRef<Group>(null)
  const canvas = useThree(state => state.gl.domElement)
  const invalidate = useThree(state => state.invalidate)
  const [mounted, setMounted] = useState<{ box: HTMLDivElement; root: Root } | null>(null)

  useEffect(() => {
    const parent = canvas.parentElement
    if (!parent) {return}
    const box = document.createElement('div')
    // Hidden until the first frame places it.
    Object.assign(box.style, { position: 'absolute', top: '0', left: '0', display: 'none', transformOrigin: '0 0' })
    parent.appendChild(box)
    const root = createRoot(box)
    setMounted({ box, root })

    return () => {
      box.remove()
      // React does not allow unmounting a root while another one is committing.
      setTimeout(() => { root.unmount() }, 0)
    }
  }, [canvas])

  useEffect(() => {
    mounted?.root.render(<div style={{ ...style, transform: 'translate(-50%, -50%)' }}>{children}</div>)
    invalidate()
  }, [children, invalidate, mounted, style])

  useFrame(({ camera, size }) => {
    if (!mounted || !anchor.current) {return}
    camera.updateMatrixWorld()
    anchor.current.updateWorldMatrix(true, false)
    world.setFromMatrixPosition(anchor.current.matrixWorld)
    const distance = world.distanceTo(camera.position)
    const spot = toScreen(world, camera, size)
    const { style: css } = mounted.box
    css.display = spot ? 'block' : 'none'
    if (!spot) {return}
    css.transform = `translate3d(${spot.x}px, ${spot.y}px, 0)`
    const { near, far } = camera as unknown as { near: number; far: number }
    css.zIndex = String(Math.round(maxZIndex * (1 - (distance - near) / (far - near))))
  })

  return <group position={position} ref={anchor} />
}
