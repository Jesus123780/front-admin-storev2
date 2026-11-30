'use client'
/* eslint-disable react/no-unknown-property -- React Three Fiber JSX: three.js props (args, position, castShadow…), not DOM attributes. */

import {
 ContactShadows, Html, OrbitControls 
} from '@react-three/drei'
import {
 Canvas, type ThreeEvent, useThree 
} from '@react-three/fiber'
import {
 memo, useCallback, useEffect, useMemo, useRef, useState 
} from 'react'
import { Plane, Vector3 } from 'three'

import {
  arrange,
  type ArrangedTable,
  type ArrangeInput,
  type Arrangement,
  changedLayouts,
  moveChair,
  moveTable,
  resetChairs,
  resetToAutomatic,
  rotateChair,
  rotateTable,
  type SavedLayout,
  sectionAreas,
  toWorld
} from './arrangement'
import {
 ArmChair, Bench, BudVase, CafeTableModel, OrderTicket, PlaceSetting, TABLE_HEIGHT 
} from './furniture'
import type { FloorStatus } from './layout'
import { tableGeometry } from './layout'
import styles from './style.module.css'

/** Status halo under each table; the label also says it in words (never color only). */
const STATUS: Record<FloorStatus, { color: string; label: string }> = {
  AVAILABLE: { color: '#22a35a', label: 'Disponible' },
  OCCUPIED: { color: '#f2a20c', label: 'Ocupada' },
  PAYMENT_PENDING: { color: '#e01e37', label: 'Por cobrar' },
  INACTIVE: { color: '#9a9aa0', label: 'Inactiva' }
}
/** drei centers labels with translate(-50%): the box must hug its content (global CSS widens divs). */
const LABEL_BOX = { width: 'max-content' } as const
const STEP = Math.PI / 12
const FLOOR = new Plane(new Vector3(0, 1, 0), 0)

type Selection = { tableId: string; chair: number | null } | null
type Drag = { tableId: string; chair: number | null; offsetX: number; offsetZ: number } | null

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value))
const floorPoint = (event: ThreeEvent<PointerEvent>): Vector3 | null => event.ray.intersectPlane(FLOOR, new Vector3())

interface TableNodeProps {
  /** Large floors skip decorative details (vase, empty place settings). */
  detailed: boolean
  table: ArrangedTable
  editing: boolean
  selection: Selection
  onPick: (event: ThreeEvent<PointerEvent>, tableId: string, chair: number | null) => void
  onOpen: (tableId: string) => void
}

/**
 * Table, its chairs (or bench), place settings, the open tab's order ticket and its label.
 * @param root0 - Props.
 * @param root0.table - Arranged table.
 * @param root0.detailed - Draw decorative details.
 * @param root0.editing - Organize mode (drag instead of open).
 * @param root0.selection - Current selection.
 * @param root0.onPick - Pointer down on the table or a chair (editor).
 * @param root0.onOpen - Click in view mode (opens the tab panel).
 * @returns Table node.
 */
const TableNode = memo(({ table, detailed, editing, selection, onPick, onOpen }: TableNodeProps) => {
  const [hover, setHover] = useState<string | null>(null)
  const dimmed = table.status === 'INACTIVE'
  const status = STATUS[table.status]
  const selectedTable = selection?.tableId === table.tableId
  const defaults = tableGeometry(table.seats).chairs
  // The back row of a long table is a bench while none of its seats was moved (other chairs may move freely).
  const backSeats = defaults.map((chair, index) => chair.side === 'back' ? index : -1).filter(index => index >= 0)
  const backInPlace = backSeats.every(index => {
    const chair = table.chairs[index]

    return chair !== undefined && Math.abs(chair.x - defaults[index].x) < 0.01 && Math.abs(chair.z - defaults[index].z) < 0.01 && Math.abs(chair.rotation - defaults[index].rotation) < 0.01
  })
  const bench = table.kind === 'rect' && backSeats.length >= 3 && backInPlace
  const benchSeats = bench ? new Set(backSeats) : new Set<number>()
  // Neutral: the order is shown as a ticket, whatever the business sells.
  const units = table.items.reduce((sum, item) => sum + item.quantity, 0)
  const orderSummary = table.items.slice(0, 4).map(item => `${item.quantity}× ${item.productName}`).join(' · ') + (table.items.length > 4 ? ` · +${table.items.length - 4} más` : '')
  const halfW = table.width / 2 - 0.17
  const halfD = table.depth / 2 - 0.17
  const plate = (index: number) => {
    const chair = table.chairs[index]

    return { x: clamp(chair.x, halfW), z: clamp(chair.z, halfD), rotation: chair.rotation + Math.PI }
  }
  const halo = Math.max(table.width, table.depth) / 2 + 0.85
  const pointer = {
    onPointerOut: () => { setHover(null); document.body.style.cursor = '' },
    onPointerOver: (event: ThreeEvent<PointerEvent>) => { event.stopPropagation(); setHover('table'); document.body.style.cursor = editing ? 'grab' : 'pointer' }
  }

  return (
    <group position={[table.x, 0, table.z]} rotation={[0, table.rotation, 0]}>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[table.kind === 'rect' ? halo / (table.depth / 2 + 0.85) : 1, 1, 1]}>
        <ringGeometry args={[(table.depth / 2 + 0.85) - (selectedTable ? 0.12 : 0.06), table.depth / 2 + 0.85, 64]} />
        <meshBasicMaterial color={editing && selectedTable ? '#ff8a3d' : status.color} opacity={selectedTable || hover ? 0.95 : 0.55} transparent />
      </mesh>

      <group
        onClick={event => { event.stopPropagation(); if (!editing) {onOpen(table.tableId)} }}
        onPointerDown={event => { if (editing) {onPick(event, table.tableId, null)} }}
        {...pointer}
      >
        <CafeTableModel depth={table.depth} dimmed={dimmed} highlight={editing && selectedTable && selection?.chair === null} kind={table.kind} width={table.width} />
        {!dimmed && detailed && <BudVase />}
      </group>

      {table.chairs.map((chair, index) => benchSeats.has(index)
        ? null
        : (
          <group
            key={index}
            onClick={event => { event.stopPropagation() }}
            onPointerDown={event => { if (editing) {onPick(event, table.tableId, index)} }}
            position={[chair.x, 0, chair.z]}
            rotation={[0, chair.rotation, 0]}
            {...pointer}
          >
            <ArmChair dimmed={dimmed} highlight={editing && selectedTable && selection?.chair === index} />
          </group>
          ))}
      {bench && (
        <group
          onClick={event => { event.stopPropagation(); if (!editing) {onOpen(table.tableId)} }}
          onPointerDown={event => { if (editing) {onPick(event, table.tableId, null)} }}
          position={[0, 0, -table.depth / 2 - 0.42]}
          {...pointer}
        >
          <Bench dimmed={dimmed} length={table.width} />
        </group>
      )}

      {!dimmed && detailed && table.chairs.map((_, index) => {
        const spot = plate(index)

        return (
          <group key={index} position={[spot.x, TABLE_HEIGHT + 0.026, spot.z]} rotation={[0, spot.rotation, 0]}>
            <PlaceSetting withGlass />
          </group>
        )
      })}

      {units > 0 && (
        <group
          onPointerOut={() => { setHover(null) }}
          onPointerOver={event => { event.stopPropagation(); setHover(orderSummary) }}
          position={[table.width / 2 - 0.12, TABLE_HEIGHT + 0.02, table.depth / 2 - 0.12]}
        >
          <OrderTicket lines={Math.min(6, table.items.length)} />
        </group>
      )}

      <Html center position={[0, TABLE_HEIGHT + 0.75, 0]} style={LABEL_BOX} zIndexRange={[10, 0]}>
        <span className={`${styles.tag} ${selectedTable || hover ? styles.tagSelected : ''}`}>
          <i aria-hidden style={{ background: status.color }} />
          <strong>{table.tableName}</strong>
          {hover !== null && hover !== 'table' ? <span className={styles.tagStatus}>{hover}</span> : (selectedTable || hover) && <span className={styles.tagStatus}>{status.label}{units > 0 ? ` · ${units} ${units === 1 ? 'producto' : 'productos'}` : ''}</span>}
        </span>
      </Html>
    </group>
  )
})
TableNode.displayName = 'TableNode'

interface EditorCanvasProps {
  arrangement: Arrangement
  editing: boolean
  selection: Selection
  setSelection: (selection: Selection) => void
  update: (next: (current: Arrangement) => Arrangement) => void
  onOpen: (tableId: string) => void
}

/**
 * Scene content + drag handling (inside the Canvas: needs the camera controls).
 * @param root0 - Props.
 * @param root0.arrangement - Plan to draw.
 * @param root0.editing - Organize mode.
 * @param root0.selection - Selection.
 * @param root0.setSelection - Select.
 * @param root0.update - Apply an edit.
 * @param root0.onOpen - Open a table's panel.
 * @returns Scene.
 */
const EditorScene = ({ arrangement, editing, selection, setSelection, update, onOpen }: EditorCanvasProps) => {
  const controls = useThree(state => state.controls) as { enabled: boolean } | null
  const drag = useRef<Drag>(null)
  const dragged = useRef(false)
  const span = Math.max(8, arrangement.bounds.maxX - arrangement.bounds.minX, arrangement.bounds.maxZ - arrangement.bounds.minZ) * 0.8
  const areas = useMemo(() => sectionAreas(arrangement.tables), [arrangement.tables])

  const pick = useCallback((event: ThreeEvent<PointerEvent>, tableId: string, chair: number | null) => {
    event.stopPropagation()
    const table = arrangement.tables.find(item => item.tableId === tableId)
    const point = floorPoint(event)
    if (!table || !point) {return}
    const origin = chair === null ? { x: table.x, z: table.z } : toWorld(table, table.chairs[chair])
    drag.current = { tableId, chair, offsetX: origin.x - point.x, offsetZ: origin.z - point.z }
    setSelection({ tableId, chair })
    if (controls) {controls.enabled = false}
    (event.target as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(event.pointerId)
    document.body.style.cursor = 'grabbing'
  }, [arrangement.tables, controls, setSelection])

  const move = (event: ThreeEvent<PointerEvent>) => {
    const current = drag.current
    if (!current) {return}
    const point = floorPoint(event)
    if (!point) {return}
    const target = { x: point.x + current.offsetX, z: point.z + current.offsetZ }
    dragged.current = true
    update(plan => {
      const table = plan.tables.find(item => item.tableId === current.tableId)
      if (!table) {return plan}

      return current.chair === null
        ? moveTable(plan, current.tableId, { x: target.x - table.x, z: target.z - table.z })
        : moveChair(plan, current.tableId, current.chair, target)
    })
  }
  const release = useCallback(() => {
    if (!drag.current) {return}
    drag.current = null
    if (controls) {controls.enabled = true}
    document.body.style.cursor = ''
  }, [controls])
  // Releasing the button outside the canvas also ends the drag.
  useEffect(() => {
    window.addEventListener('pointerup', release)

    return () => { window.removeEventListener('pointerup', release) }
  }, [release])

  return (
    <>
      <color args={['#f1ede7']} attach='background' />
      <fog args={['#f1ede7', span * 1.8, span * 3.6]} attach='fog' />
      <hemisphereLight args={['#ffffff', '#d9cdbd', 0.8]} />
      <directionalLight
        castShadow
        intensity={1.7}
        position={[span * 0.35, span * 0.9, span * 0.45]}
        shadow-bias={-0.0004}
        shadow-camera-bottom={-span}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-mapSize={[2048, 2048]}
      />

      {/* Floor: also receives the drag moves (captured pointer) and clears the selection. */}
      <mesh
        onPointerMove={move}
        onPointerUp={release}
        onClick={() => {
          // The click that ends a drag is not a «click on empty floor».
          if (editing && !dragged.current) {setSelection(null)}
          dragged.current = false
        }}
        position={[0, -0.01, 0]}
        receiveShadow
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[span * 6, span * 6]} />
        <meshStandardMaterial color='#dcd3c6' roughness={0.92} />
      </mesh>

      {areas.map(area => (
        <group key={area.section}>
          <mesh position={[area.x, 0.002, area.z]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[area.width, area.depth]} />
            <meshStandardMaterial color='#cfb18f' roughness={0.75} />
          </mesh>
          <Html center position={[area.x, 0.05, area.z + area.depth / 2 + 0.35]} style={LABEL_BOX} zIndexRange={[5, 0]}>
            <span className={styles.zoneLabel}>{area.section}</span>
          </Html>
        </group>
      ))}

      <group onPointerMove={move} onPointerUp={release}>
        {arrangement.tables.map(table => (
          <TableNode detailed={arrangement.tables.length <= 40} editing={editing} key={table.tableId} onOpen={onOpen} onPick={pick} selection={selection} table={table} />
        ))}
      </group>

      <ContactShadows blur={2.4} far={1.5} opacity={0.4} position={[0, 0.001, 0]} scale={span * 2} />
      {/* Organizing: the pointer moves furniture (camera only zooms); viewing: free camera. */}
      <OrbitControls
        dampingFactor={0.08}
        enableDamping
        enablePan={!editing}
        enableRotate={!editing}
        makeDefault
        maxDistance={span * 2.4}
        maxPolarAngle={Math.PI / 2.25}
        minDistance={2}
      />
    </>
  )
}

interface FloorSceneProps {
  tables: readonly ArrangeInput[]
  selectedTableId: string | null
  onSelect: (tableId: string) => void
  canEdit: boolean
  saving: boolean
  onSave: (changes: Array<{ tableId: string; layout: SavedLayout | null }>) => Promise<boolean>
}

/**
 * 3D floor: live status and served orders; «Organizar» lets staff with settings access
 * drag tables (with their chairs) and single chairs, rotate them (buttons or R / Shift+R)
 * with collisions, and save the arrangement for every device.
 * @param root0 - Props.
 * @param root0.tables - Floor tables (status, saved layout, active order lines).
 * @param root0.selectedTableId - Table whose panel is open.
 * @param root0.onSelect - Opens a table's panel.
 * @param root0.canEdit - May organize the floor.
 * @param root0.saving - Save in progress.
 * @param root0.onSave - Persists the changed layouts.
 * @returns 3D floor.
 */
export default function FloorScene ({ tables, selectedTableId, onSelect, canEdit, saving, onSave }: FloorSceneProps) {
  const live = useMemo(() => arrange(tables), [tables])
  const [draft, setDraft] = useState<{ initial: Arrangement; current: Arrangement } | null>(null)
  const [selection, setSelection] = useState<Selection>(null)
  const editing = draft !== null

  // While organizing, positions come from the draft; status and orders stay live.
  const shown = useMemo<Arrangement>(() => {
    if (!draft) {return live}
    const placed = new Map(draft.current.tables.map(table => [table.tableId, table]))

    return {
      bounds: draft.current.bounds,
      auto: draft.current.auto,
      tables: live.tables.map(table => {
        const position = placed.get(table.tableId)

        return position ? { ...table, x: position.x, z: position.z, rotation: position.rotation, chairs: position.chairs, defaultChairs: position.defaultChairs } : table
      })
    }
  }, [draft, live])
  const changes = useMemo(() => (draft ? changedLayouts(draft.initial, draft.current) : []), [draft])

  const update = useCallback((next: (current: Arrangement) => Arrangement) => {
    setDraft(current => (current ? { ...current, current: next(current.current) } : current))
  }, [])
  const rotate = useCallback((direction: 1 | -1) => {
    if (!selection) {return}
    update(plan => selection.chair === null
      ? rotateTable(plan, selection.tableId, direction * STEP)
      : rotateChair(plan, selection.tableId, selection.chair, direction * STEP))
  }, [selection, update])

  useEffect(() => {
    if (!editing) {return}
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /input|textarea|select/i.test(target.tagName)) {return}
      if (event.key === 'r' || event.key === 'R') { event.preventDefault(); rotate(event.shiftKey ? -1 : 1) }
      if (event.key === 'Escape') {setSelection(null)}
    }
    window.addEventListener('keydown', onKey)

    return () => { window.removeEventListener('keydown', onKey) }
  }, [editing, rotate])

  const start = () => { setDraft({ initial: live, current: live }); setSelection(null) }
  const discard = () => { setDraft(null); setSelection(null) }
  const save = async () => {
    if (changes.length === 0) { discard(); return }
    if (await onSave(changes)) {discard()}
  }
  const selectedName = selection ? shown.tables.find(table => table.tableId === selection.tableId)?.tableName : null

  return (
    <div className={styles.stage}>
      {/* Renders only when something changes (camera, drag, live data): idle floors cost nothing. */}
      <Canvas camera={{ fov: 38, position: [0, 9, 11] }} dpr={[1, 2]} frameloop='demand' shadows>
        <EditorScene
          arrangement={shown}
          editing={editing}
          onOpen={onSelect}
          selection={editing ? selection : (selectedTableId ? { tableId: selectedTableId, chair: null } : null)}
          setSelection={setSelection}
          update={update}
        />
      </Canvas>

      {canEdit && (
        <div className={styles.toolbar} role='toolbar' aria-label='Organizar salón'>
          {!editing
            ? <button className={styles.toolButton} onClick={start} type='button'>Organizar salón</button>
            : (
              <>
                <span className={styles.toolHint}>
                  {selectedName ? `${selectedName}${selection?.chair !== null && selection ? ` · silla ${selection.chair + 1}` : ''}` : 'Arrastra una mesa o una silla'}
                </span>
                <button aria-label='Girar a la izquierda' className={styles.toolButton} disabled={!selection} onClick={() => { rotate(1) }} title='Girar (R)' type='button'>⟲</button>
                <button aria-label='Girar a la derecha' className={styles.toolButton} disabled={!selection} onClick={() => { rotate(-1) }} title='Girar (Shift+R)' type='button'>⟳</button>
                <button className={styles.toolButton} disabled={!selection} onClick={() => { if (selection) {update(plan => resetChairs(plan, selection.tableId))} }} type='button'>Sillas por defecto</button>
                <button className={styles.toolButton} disabled={!selection} onClick={() => { if (selection) {update(plan => resetToAutomatic(plan, selection.tableId))} }} title='Vuelve al lugar de la distribución automática' type='button'>Automática</button>
                <button className={styles.toolButton} disabled={saving} onClick={discard} type='button'>Descartar</button>
                <button className={`${styles.toolButton} ${styles.toolPrimary}`} disabled={saving} onClick={() => { void save() }} type='button'>
                  {saving ? 'Guardando…' : changes.length > 0 ? `Guardar (${changes.length})` : 'Listo'}
                </button>
              </>
              )}
        </div>
      )}

      <p className={styles.help}>
        {editing
          ? 'Arrastra mesas (con sus sillas) o sillas sueltas · R gira · rueda acerca · sal de «Organizar» para mover la cámara'
          : 'Arrastra para girar · rueda o pellizco para acercar · toca una mesa para ver su cuenta'}
      </p>
    </div>
  )
}
