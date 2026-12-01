'use client'

import Link from 'next/link'
import {
  useStoreTableManager,
  useStoreTables,
  useTableFloor
} from 'npm-pkg-hook'
import {
  AlertInfo,
  Icon,
  InputHooks,
  RippleButton,
  StatusTag,
  Text
} from 'pkg-components'
import {
  type ComponentProps,
  type FormEvent,
  useContext,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { isTableBusy } from '../../orders/create/tableBusy'
import {
  batchNames,
  type CatalogTable,
  clampSeats,
  groupBySection,
  isNameTaken,
  MAX_BATCH,
  MAX_SEATS,
  MIN_SEATS,
  nextNumber,
  SEAT_PRESETS,
  sectionsOf,
  suggestNextName,
  toCatalog
} from '../helpers/table-catalog.utils'
import { TablePreview } from '../TablePreview'
import styles from './style.module.css'

type EditorMode = { kind: 'create' } | { kind: 'batch' } | { kind: 'edit'; table: CatalogTable }
type Filter = 'all' | 'active' | 'inactive'

interface Draft { tableName: string; seats: number; section: string; count: number; prefix: string; start: number }

/**
 * Text input with its error message below (InputHooks only paints its own fixed message).
 * @param root0 - InputHooks props plus the error text.
 * @param root0.error - Error message for this field.
 * @returns Field.
 */
const Field = ({ error, ...props }: Omit<ComponentProps<typeof InputHooks>, 'error'> & { error?: string }) => (
  <div className={styles.inputField}>
    <InputHooks {...props} error={false} />
    {error !== undefined && <span className={styles.error} role='alert'>{error}</span>}
  </div>
)

const seatLabel = (seats: number): string => `${seats} ${seats === 1 ? 'asiento' : 'asientos'}`

/**
 * Seats: quick presets + exact stepper (1–30).
 * @param root0 - Props.
 * @param root0.value - Seats.
 * @param root0.onChange - Change handler.
 * @param root0.error - Field error.
 * @returns Seat picker.
 */
const SeatPicker = ({ value, onChange, error }: { value: number; onChange: (seats: number) => void; error?: string }) => (
  <fieldset className={styles.field}>
    <legend className={styles.fieldLabel}>Asientos</legend>
    <div className={styles.presets} role='group' aria-label='Capacidad rápida'>
      {SEAT_PRESETS.map(preset => (
        <button
          aria-pressed={value === preset}
          className={`${styles.chip} ${value === preset ? styles.chipActive : ''}`}
          key={preset}
          onClick={() => { onChange(preset) }}
          type='button'
        >
          {preset}
        </button>
      ))}
    </div>
    <div className={styles.stepper}>
      <button aria-label='Quitar un asiento' className={styles.stepButton} disabled={value <= MIN_SEATS} onClick={() => { onChange(clampSeats(value - 1)) }} type='button'>−</button>
      <input
        aria-label='Cantidad exacta de asientos'
        className={styles.stepInput}
        inputMode='numeric'
        max={MAX_SEATS}
        min={MIN_SEATS}
        onChange={event => { onChange(clampSeats(event.target.value)) }}
        type='number'
        value={value}
      />
      <button aria-label='Agregar un asiento' className={styles.stepButton} disabled={value >= MAX_SEATS} onClick={() => { onChange(clampSeats(value + 1)) }} type='button'>+</button>
      <span className={styles.hint}>Entre {MIN_SEATS} y {MAX_SEATS}</span>
    </div>
    {error !== undefined && <span className={styles.error} role='alert'>{error}</span>}
  </fieldset>
)

/**
 * Table catalog («Crear mesas»): one screen with the tables grouped by section and an
 * editor beside them to create one, create several at once, edit, activate or
 * deactivate. Changes reach the floor («Salón») of every device in real time.
 * @returns Table catalog.
 */
export const TableSeating = () => {
  const { sendNotification } = useContext(Context)
  const { can } = useAccess()
  const canEdit = can('settings', 'update')
  const [data, { loading, error, refetch }] = useStoreTables() as [{ storeTables?: Array<Record<string, unknown> | null> } | undefined, { loading: boolean; error?: unknown; refetch: () => Promise<unknown> }]
  // A failed load must not look like «no tables».
  const loadFailed = !loading && error !== undefined && error !== null && (data?.storeTables ?? null) === null
  const { tables: floor } = useTableFloor()
  const { createTables, updateTable, pending } = useStoreTableManager({ sendNotification })

  const tables = useMemo(() => toCatalog(data?.storeTables), [data])
  const occupied = useMemo(() => new Set(floor.filter(isTableBusy).map(table => table.tableId)), [floor])
  const sections = useMemo(() => sectionsOf(tables), [tables])

  const [mode, setMode] = useState<EditorMode | null>(null)
  const [draft, setDraft] = useState<Draft>({ tableName: '', seats: 4, section: '', count: 4, prefix: 'Mesa', start: 1 })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es')

    return tables.filter(table =>
      (filter === 'all' || (filter === 'active') === table.active) &&
      (term === '' || `${table.tableName} ${table.section}`.toLocaleLowerCase('es').includes(term)))
  }, [tables, filter, search])
  const groups = useMemo(() => groupBySection(visible), [visible])
  const activeCount = tables.filter(table => table.active).length
  const totalSeats = tables.filter(table => table.active).reduce((sum, table) => sum + table.seats, 0)

  const open = (next: EditorMode) => {
    setErrors({})
    if (next.kind === 'edit') {
      setDraft(current => ({ ...current, tableName: next.table.tableName, seats: next.table.seats, section: next.table.section }))
    } else {
      const section = draft.section !== '' ? draft.section : sections[0] ?? ''
      setDraft(current => ({ ...current, tableName: suggestNextName(tables), section, prefix: 'Mesa', start: nextNumber(tables, 'Mesa') }))
    }
    setMode(next)
  }
  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setDraft(current => ({ ...current, [field]: value }))
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([name]) => name !== field)))
  }

  const names = mode?.kind === 'batch' ? batchNames(draft.prefix, draft.start, draft.count) : []
  const batchConflicts = names.filter(name => isNameTaken(tables, name))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mode === null || pending) {return}
    if (mode.kind === 'batch') {
      if (names.length === 0) { setErrors({ count: 'Indica cuántas mesas crear' }); return }
      if (batchConflicts.length > 0) { setErrors({ prefix: `Ya existen: ${batchConflicts.slice(0, 3).join(', ')}${batchConflicts.length > 3 ? '…' : ''}` }); return }
      const result = await createTables(names.map(tableName => ({ tableName, seats: draft.seats, section: draft.section })))
      if (result.success) {setMode(null)}
      else {setErrors(result.fieldErrors)}

      return
    }
    const name = draft.tableName.trim()
    const exceptId = mode.kind === 'edit' ? mode.table.tableId : null
    if (name === '') { setErrors({ tableName: 'Escribe un nombre' }); return }
    if (isNameTaken(tables, name, exceptId)) { setErrors({ tableName: 'Ese nombre ya está en uso' }); return }
    const result = mode.kind === 'edit'
      ? await updateTable({ tableId: mode.table.tableId, tableName: name, seats: draft.seats, section: draft.section })
      : await createTables([{ tableName: name, seats: draft.seats, section: draft.section }])
    if (!result.success) { setErrors(result.fieldErrors); return }
    if (mode.kind === 'edit') { setMode(null); return }
    // Ready for the next one: same section and seats, next number.
    setDraft(current => ({ ...current, tableName: `Mesa ${nextNumber([...tables, { tableId: '_', tableName: name, seats: 1, section: '', active: true }], 'Mesa')}` }))
  }

  const toggleActive = async (table: CatalogTable) => {
    await updateTable({ tableId: table.tableId, active: !table.active })
  }

  const editing = mode?.kind === 'edit' ? mode.table : null

  return (
    <div className={styles.wrapper}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <Text size='xl' weight='bold'>Mesas</Text>
          <Text size='sm' className={styles.muted}>
            Define las mesas de tu comercio. Las verás en el Salón para abrir cuentas y cobrar.
          </Text>
        </div>
        <dl className={styles.stats}>
          <div><dt>Activas</dt><dd>{activeCount}</dd></div>
          <div><dt>Asientos</dt><dd>{totalSeats}</dd></div>
          <div><dt>Con cuenta</dt><dd>{occupied.size}</dd></div>
        </dl>
        <div className={styles.headerActions}>
          <Link className={styles.linkButton} href='/tables'>
            <Icon icon='IconChair' size={14} /> Ver en Salón
          </Link>
          {canEdit && (
            <>
              <button className={styles.secondaryButton} onClick={() => { open({ kind: 'batch' }) }} type='button'>Crear varias</button>
              <button className={styles.primaryButton} onClick={() => { open({ kind: 'create' }) }} type='button'>
                <Icon color='#ffffff' icon='IconPlus' size={14} /> Nueva mesa
              </button>
            </>
          )}
        </div>
      </header>

      <div className={`${styles.layout} ${mode !== null ? styles.layoutWithEditor : ''}`}>
        <section className={styles.list} aria-label='Mesas creadas'>
          {tables.length > 0 && (
            <div className={styles.toolbar}>
              <input
                aria-label='Buscar mesa o sección'
                className={styles.search}
                onChange={event => { setSearch(event.target.value) }}
                placeholder='Buscar mesa o sección'
                type='search'
                value={search}
              />
              <div className={styles.segmented} role='group' aria-label='Filtrar por estado'>
                {([['all', 'Todas', tables.length, null], ['active', 'Activas', activeCount, 'success'], ['inactive', 'Inactivas', tables.length - activeCount, 'expired']] as const).map(([value, label, count, tone]) => {
                  const content = <>{label}<span className={styles.filterCount}>{count}</span></>
                  return (
                    <button aria-pressed={filter === value} className={filter === value ? styles.segmentActive : ''} key={value} onClick={() => { setFilter(value) }} type='button'>
                      {tone === null ? <span className={styles.filterAll}>{content}</span> : <StatusTag label={content} tone={tone} />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {loading && tables.length === 0 && (
            <div className={styles.grid} aria-busy='true'>
              {Array.from({ length: 6 }, (_, index) => <div className={`${styles.card} ${styles.skeleton}`} key={index} />)}
            </div>
          )}

          {loadFailed && (
            <div className={styles.empty} role='alert'>
              <Text size='lg' weight='bold'>No fue posible cargar las mesas</Text>
              <Text size='sm' className={styles.muted}>Revisa la conexión e inténtalo de nuevo.</Text>
              <button className={styles.secondaryButton} onClick={() => { void refetch() }} type='button'>Reintentar</button>
            </div>
          )}

          {!loading && !loadFailed && tables.length === 0 && (
            <div className={styles.empty}>
              <TablePreview seats={4} size={120} />
              <Text size='lg' weight='bold'>Aún no tienes mesas</Text>
              <Text size='sm' className={styles.muted}>Crea una mesa o varias a la vez («Mesa 1» a «Mesa 10») y organízalas por sección.</Text>
              {canEdit && <div className={styles.emptyAction}><RippleButton onClick={() => { open({ kind: 'batch' }) }} type='button'>Crear mis mesas</RippleButton></div>}
            </div>
          )}

          {tables.length > 0 && visible.length === 0 && (
            <Text size='sm' className={styles.muted}>Ninguna mesa coincide con la búsqueda.</Text>
          )}

          {groups.map(group => (
            <div className={styles.group} key={group.section}>
              <h3 className={styles.groupTitle}>
                {group.section}
                <span>{group.tables.length} {group.tables.length === 1 ? 'mesa' : 'mesas'} · {seatLabel(group.seats)}</span>
                {(() => {
                  const withTab = group.tables.filter(table => table.active && occupied.has(table.tableId)).length
                  const inactive = group.tables.filter(table => !table.active).length
                  return (
                    <>
                      {withTab > 0 && <StatusTag label={`${withTab} con cuenta`} size='sm' tone='progress' />}
                      {inactive > 0 && <StatusTag label={`${inactive} ${inactive === 1 ? 'inactiva' : 'inactivas'}`} size='sm' tone='expired' />}
                    </>
                  )
                })()}
              </h3>
              <ul className={styles.grid}>
                {group.tables.map(table => {
                  const hasSession = occupied.has(table.tableId)
                  const selected = editing?.tableId === table.tableId

                  return (
                    <li className={`${styles.card} ${selected ? styles.cardSelected : ''} ${table.active ? '' : styles.cardInactive}`} key={table.tableId}>
                      <TablePreview muted={!table.active} seats={table.seats} size={96} />
                      <div className={styles.cardBody}>
                        <strong className={styles.cardTitle} title={table.tableName}>{table.tableName}</strong>
                        <span className={styles.cardMeta}>{seatLabel(table.seats)}</span>
                        <StatusTag
                          label={!table.active ? 'Inactiva' : hasSession ? 'Cuenta abierta' : 'Disponible'}
                          size='sm'
                          tone={!table.active ? 'expired' : hasSession ? 'progress' : 'success'}
                        />
                      </div>
                      {canEdit && (
                        <div className={styles.cardActions}>
                          <button className={styles.textButton} onClick={() => { open({ kind: 'edit', table }) }} type='button'>Editar</button>
                          <button
                            className={styles.textButton}
                            disabled={pending || (table.active && hasSession)}
                            onClick={() => { void toggleActive(table) }}
                            title={table.active && hasSession ? 'Cobra o cancela la cuenta antes de desactivarla' : undefined}
                            type='button'
                          >
                            {table.active ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>

        {mode !== null && canEdit && (
          <aside className={styles.editor} aria-label='Editor de mesa'>
            <form className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
              <div className={styles.editorHeader}>
                <Text size='lg' weight='bold'>
                  {mode.kind === 'edit' ? `Editar ${mode.table.tableName}` : mode.kind === 'batch' ? 'Crear varias mesas' : 'Nueva mesa'}
                </Text>
                <button aria-label='Cerrar editor' className={styles.close} onClick={() => { setMode(null) }} type='button'>×</button>
              </div>

              {mode.kind !== 'edit' && (
                <div className={styles.segmented} role='group' aria-label='Cantidad de mesas'>
                  <button aria-pressed={mode.kind === 'create'} className={mode.kind === 'create' ? styles.segmentActive : ''} onClick={() => { open({ kind: 'create' }) }} type='button'>Una mesa</button>
                  <button aria-pressed={mode.kind === 'batch'} className={mode.kind === 'batch' ? styles.segmentActive : ''} onClick={() => { open({ kind: 'batch' }) }} type='button'>Varias</button>
                </div>
              )}

              <div className={styles.previewBox}>
                <TablePreview label={mode.kind === 'batch' ? `×${names.length}` : undefined} seats={draft.seats} size={170} />
                <span className={styles.previewCaption}>{seatLabel(draft.seats)}</span>
              </div>

              {mode.kind === 'batch'
                ? (
                  <>
                    <div className={styles.row}>
                      <Field error={errors.prefix} name='prefix' onChange={event => { set('prefix', event.target.value) }} title='Nombre base' value={draft.prefix} width='100%' />
                      <Field error={errors.start} name='start' numeric onChange={event => { set('start', Math.max(1, Math.trunc(Number(event.target.value)) || 1)) }} title='Desde' value={String(draft.start)} width='100%' />
                      <Field error={errors.count} name='count' numeric onChange={event => { set('count', Math.max(0, Math.min(MAX_BATCH, Math.trunc(Number(event.target.value)) || 0))) }} title='Cantidad' value={String(draft.count)} width='100%' />
                    </div>
                    <p className={styles.hint}>
                      {names.length === 0 ? `Entre 1 y ${MAX_BATCH} mesas.` : `Se crearán: ${names[0]}${names.length > 1 ? ` … ${names[names.length - 1]}` : ''} (${names.length})`}
                    </p>
                    {batchConflicts.length > 0 && <AlertInfo message={`Ya existen ${batchConflicts.length}: ${batchConflicts.slice(0, 3).join(', ')}. Cambia el número inicial.`} type='warning' />}
                  </>
                  )
                : (
                  <Field
                    autoFocus
                    error={errors.tableName}
                    name='tableName'
                    onChange={event => { set('tableName', event.target.value) }}
                    required
                    title='Nombre de la mesa'
                    value={draft.tableName}
                    width='100%'
                  />
                  )}

              <div className={styles.field}>
                <Field error={errors.section} name='section' onChange={event => { set('section', event.target.value) }} title='Sección (opcional)' value={draft.section} width='100%' />
                {sections.length > 0 && (
                  <div className={styles.presets} aria-label='Secciones existentes'>
                    {sections.slice(0, 6).map(section => (
                      <button aria-pressed={draft.section === section} className={`${styles.chip} ${draft.section === section ? styles.chipActive : ''}`} key={section} onClick={() => { set('section', section) }} type='button'>{section}</button>
                    ))}
                  </div>
                )}
              </div>

              <SeatPicker error={errors.seats} onChange={seats => { set('seats', seats) }} value={draft.seats} />

              {editing !== null && occupied.has(editing.tableId) && (
                <AlertInfo message='Esta mesa tiene una cuenta abierta. Puedes cambiar su nombre o asientos; la cuenta no se ve afectada.' type='info' />
              )}

              <div className={styles.formActions}>
                <button className={styles.secondaryButton} onClick={() => { setMode(null) }} type='button'>Cancelar</button>
                <RippleButton disabled={pending || (mode.kind === 'batch' && (names.length === 0 || batchConflicts.length > 0))} loading={pending} type='submit'>
                  {mode.kind === 'edit' ? 'Guardar cambios' : mode.kind === 'batch' ? `Crear ${names.length} ${names.length === 1 ? 'mesa' : 'mesas'}` : 'Crear mesa'}
                </RippleButton>
              </div>
              {mode.kind === 'create' && <p className={styles.hint}>Al crearla, el formulario queda listo para la siguiente.</p>}
            </form>
          </aside>
        )}
      </div>
    </div>
  )
}
