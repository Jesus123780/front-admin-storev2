'use client'

import {
  type SupplierImportJob, type SupplierImportPayload, type SupplierImportRow, type SupplierImportRowChange, type SupplierImportRowKind, useCompactWidth, useSupplierImportMutations, useSupplierImportRows
} from 'npm-pkg-hook'
import {
 formatNumber, Options, SearchBar, Section, Skeleton, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import {
 type RefObject, useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import {
 EmptyState, PAGE_SIZE, Pager, StepFooter
} from '../../product/import/shared'
import wizard from '../../product/import/styles.module.css'
import styles from './import.module.css'
import {
 type BulkAnswer, questionCount, Questions
} from './Questions'
import { ReviewRow } from './ReviewRow'
import {
 bulkFeedback, footerHint, KINDS, STATES
} from './reviewStatus'
import { RowEditor } from './RowEditor'
import type { RowDrafts } from './rowForm'

/** Ancho desde el que caben las seis columnas; por debajo, cada proveedor es una tarjeta. */
const TABLE_WIDTH = 912
const column = (id: string, name: string, width: string, minWidth: number): TableTitleColumn => ({ id, name, width, minWidth, sortable: false, draggable: false, resizable: false, arrow: false })
const COLUMNS: TableTitleColumn[] = [
  column('row', 'Fila', '56px', 56), column('supplier', 'Proveedor', '1.2fr', 180), column('contact', 'Contacto', '1fr', 150), column('validation', 'Validación', '1.3fr', 185), column('outcome', 'Al guardar', '1fr', 145), column('actions', 'Acciones', '196px', 196)
]
const SKELETON_ROWS = [0, 1, 2]

/** Paso 2: qué se crea, qué se actualiza y qué falta por decidir o corregir. */
export const ReviewStep = ({ job, canEdit, canUpdate, drafts, busy, notice, onSettled, onBack, onNext }: {
  job: SupplierImportJob, canEdit: boolean, /** Puede cambiar proveedores que ya existen. */ canUpdate: boolean
  drafts: RefObject<RowDrafts>, /** Cambios enviados que aún no terminan. */ busy: RefObject<number>
  /** Por qué no se avanzó; ocupa el lugar de la ayuda junto a «Continuar». */ notice: string, /** Terminó un cambio o se cerró un editor: el aviso ya no aplica. */ onSettled: () => void
  onBack: () => void, onNext: () => void
}) => {
  const [root, compact] = useCompactWidth<HTMLDivElement>(TABLE_WIDTH - 1)
  const [state, setState] = useState<typeof STATES[number]['id']>('ALL')
  const [kind, setKind] = useState<SupplierImportRowKind | null>(null)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [failure, setFailure] = useState('')
  const [feedback, setFeedback] = useState({ text: '', errors: false })
  const [questionsOpen, setQuestionsOpen] = useState<boolean | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const { updateRows, bulkUpdate, saving } = useSupplierImportMutations()
  useEffect(() => {
    if (search === term) {return undefined}
    const timer = window.setTimeout(() => { setTerm(search); setPage(0) }, 280)
    return () => window.clearTimeout(timer)
  }, [search, term])
  const filter = useMemo(() => ({ kind, state: state === 'ALL' ? null : state, search: term }), [kind, state, term])
  const list = useSupplierImportRows(job.id, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  // Resolver la última fila de una página la deja vacía: se vuelve a la última que existe.
  useEffect(() => {
    const last = Math.max(0, Math.ceil(list.total / PAGE_SIZE) - 1)
    if (!list.loading && page > last) {setPage(last)}
  }, [list.loading, list.total, page])

  const { summary } = job
  const disabled = !canEdit || saving
  /** Fila cuyo botón puede desaparecer con el cambio en curso; null = una respuesta para muchas filas. */
  const restore = useRef<{ row: string | null, /** Falta que llegue la lista nueva. */ waiting: boolean, loading: boolean } | null>(null)
  // Sin dependencias a propósito: el botón puede desaparecer al guardar o después, cuando llega la lista. Solo actúa si el foco se perdió.
  useEffect(() => {
    const target = restore.current
    if (!target || saving) {return}
    if (document.activeElement === document.body) {
      const actions = [...root.current?.querySelectorAll<HTMLElement>('[data-actions]') ?? []].find(({ dataset }) => dataset.actions === target.row)
      const next = actions?.querySelector<HTMLElement>('[data-edit]:not(:disabled)') ?? actions?.querySelector<HTMLElement>('button:not(:disabled)') ?? root.current?.querySelector<HTMLElement>('[data-tone][aria-pressed="true"]')
      next?.focus({ preventScroll: true })
    }
    if (list.loading) {target.loading = true} else if (target.loading || !target.waiting) {restore.current = null}
  })
  const close = useCallback((id: string) => { restore.current = { row: id, waiting: false, loading: false }; setEditing(null); onSettled() }, [onSettled])

  const run = async (row: string | null, action: () => Promise<SupplierImportPayload>): Promise<SupplierImportPayload> => {
    setFailure('')
    setFeedback({ text: '', errors: false })
    const target = { row, waiting: true, loading: false }
    restore.current = target
    busy.current += 1
    try {
      const result = await action()
      if (!result.success) {
        target.waiting = false
        setFailure(result.message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')
      }
      return result
    } finally {
      busy.current -= 1
      onSettled()
    }
  }
  /** Lo guardado u omitido deja de ser una corrección pendiente; si falla, se conserva. */
  const patch = async (row: SupplierImportRow, change: SupplierImportRowChange) => {
    const { success } = await run(row.id, () => updateRows(job.id, [{ id: row.id, ...change }]))
    if (success && (change.cells || change.action === 'SKIP')) {drafts.current.delete(row.id)}
    return success
  }
  // Estables: abrir el editor de una fila no vuelve a dibujar las demás; guardar sí, porque todas se deshabilitan.
  const latestPatch = useRef(patch)
  latestPatch.current = patch
  const toggle = useCallback((id: string) => setEditing(current => current === id ? null : id), [])
  const change = useCallback((row: SupplierImportRow, next: SupplierImportRowChange) => { setEditing(current => current === row.id ? null : current); void latestPatch.current(row, next) }, [])
  const answer: BulkAnswer = (target, next, skipped) => {
    if (!summary) {return}
    void run(null, () => bulkUpdate(job.id, target, next)).then(result => {
      const after = result.job?.summary
      if (result.success) {setFeedback({ text: bulkFeedback(summary, after, skipped), errors: Boolean(after && after.errorRows > summary.errorRows) })}
    })
  }

  const rows = list.items
  const isOpen = (row: SupplierImportRow) => editing === row.id && row.state !== 'SKIPPED'
  const renderRow = (row: SupplierImportRow, columns?: TableTitleColumn[]) => (
    <ReviewRow
      canUpdate={canUpdate} columns={columns} disabled={disabled} editing={isOpen(row)} key={row.id} row={row} onChange={change} onEdit={toggle}
      editor={isOpen(row)
        ? <RowEditor
          drafts={drafts} row={row} saving={saving} onCancel={() => { drafts.current.delete(row.id); close(row.id) }}
          onSave={next => { void patch(row, next).then(ok => { if (ok) {close(row.id)} }) }}
          onSkip={row.state === 'BLOCKED' ? () => change(row, { action: 'SKIP' }) : undefined}
        />
        : undefined}
    />
  )

  if (!summary) {return <Text role='status'>Cargando los proveedores…</Text>}
  const go = (next: () => void) => { restore.current = null; next(); setPage(0); setEditing(null) }
  const kinds = KINDS.filter(({ id, count }) => id === kind || count(summary) > 0)
  const questions = questionCount(summary)
  const questionList = questions > 0 && <Questions canUpdate={canUpdate} disabled={disabled} jobId={job.id} summary={summary} onAnswer={answer} />
  const filters = (summary.totalRows > 1 || search !== '') && (
    <div className={styles.toolbar}>
      <div className={styles.search}><SearchBar ariaLabel='Buscar por nombre o documento' formAriaLabel='Buscar proveedores del archivo' handleChange={value => { restore.current = null; setSearch(value) }} loading={search !== term || (list.loading && term !== '')} padding='0' placeholder='Buscar por nombre o documento' value={search} onClear={() => setSearch('')} /></div>
      {(kinds.length > 1 || kind !== null) && (
        <div aria-label='Filtrar por origen' className={wizard.chips} role='group'>
          {kinds.map(({ id, label, count }) => <button aria-pressed={kind === id} className={styles.chip} key={id} type='button' onClick={() => go(() => setKind(kind === id ? null : id))}>{label} · {formatNumber(count(summary))}</button>)}
        </div>
      )}
    </div>
  )
  const firstLoad = list.loading && rows.length === 0
  const renderBody = (_rows: unknown[], columns: TableTitleColumn[]) => firstLoad
    ? SKELETON_ROWS.map(index => <Section aria-hidden='true' className={styles.row} columnWidth={columns} key={index}>{columns.map((title, col) => <TableCell className={styles.cell} col={col} focusable={false} key={title.id} row={index}><Skeleton height={14} width='70%' /></TableCell>)}</Section>)
    : rows.map(row => renderRow(row, columns))

  return (
    <div className={wizard.panel} data-compact={compact || undefined} ref={root}>
      <div aria-label='Filtrar por estado' className={styles.states} role='group'>
        {STATES.map(({ id, label, tone, count }) => {
          const value = count(summary)
          return (
            <button aria-label={`${label}: ${formatNumber(value)}`} aria-pressed={state === id} className={styles.state} data-empty={value === 0 || undefined} data-tone={tone} disabled={value === 0 && state !== id} key={id} type='button' onClick={() => go(() => setState(id))}>
              <span className={styles.stateCount}>{formatNumber(value)}</span><span className={styles.stateLabel}>{label}</span>
            </button>
          )
        })}
      </div>

      {questionList && (questions > 1
        ? <Options overflowVisible active={questionsOpen ?? !compact} density='compact' handleClick={() => setQuestionsOpen(!(questionsOpen ?? !compact))} label={`${formatNumber(questions)} preguntas sobre el archivo`} variant='bordered'>{questionList}</Options>
        : questionList)}
      <div aria-live='polite' className={styles.feedback} role='status'>{feedback.text && <><Text size='sm'>{feedback.text}</Text>{feedback.errors && state !== 'BLOCKED' && <button className={styles.more} type='button' onClick={() => { go(() => { setKind(null); setState('BLOCKED'); setFeedback({ text: '', errors: false }) }); restore.current = { row: null, waiting: false, loading: false } }}>Ver los errores</button>}</>}</div>
      {failure && <div className={wizard.alert} role='alert'><Text>{failure}</Text></div>}

      {filters && (compact
        ? <Options active={filtersOpen} className={styles.filterPanel} density='compact' handleClick={() => setFiltersOpen(open => !open)} label={kind !== null || term !== '' ? 'Buscar y filtrar (activo)' : 'Buscar y filtrar'} variant='bordered'>{filters}</Options>
        : filters)}

      {list.errorMessage && <div className={wizard.alert} role='alert'><Text>{list.errorMessage}</Text></div>}
      {!list.loading && rows.length === 0 && !list.errorMessage
        ? <EmptyState title='No hay proveedores en esta vista'>Cambia el filtro o la búsqueda.</EmptyState>
        : compact
          ? <ul aria-busy={list.loading || saving} aria-label='Proveedores del archivo' className={styles.cards}>{firstLoad ? SKELETON_ROWS.map(index => <li aria-hidden='true' className={styles.card} key={index}><Skeleton height={14} width='60%' /><Skeleton height={14} width='85%' /></li>) : rows.map(row => renderRow(row))}</ul>
          : <Table autoDetectColumnTypes={false} className={styles.table} data={rows} enableColumnDrag={false} enableColumnFormatting={false} enableColumnResize={false} enableKeyboardNav={false} loading={list.loading || saving} minColumnWidth={56} renderBody={renderBody} titles={COLUMNS} />}
      <Pager neutral loading={list.loading} page={page} total={list.total} onPage={next => { restore.current = null; setEditing(null); setPage(next) }} />
      <StepFooter neutralBack className={styles.stepFooter} hint={notice || footerHint(summary)} nextDisabled={summary.toCreate + summary.toUpdate === 0 || saving} onBack={onBack} onNext={onNext} />
    </div>
  )
}
