'use client'

import {
  SUPPLIER_IMPORT_FIELDS, type SupplierImportJob, type SupplierImportPayload, type SupplierImportRow, type SupplierImportRowChange, type SupplierImportRowFilter, type SupplierImportSummary, useSupplierImportMutations, useSupplierImportRows
} from 'npm-pkg-hook'
import {
 Button, formatNumber, StatusTag, Text
} from 'pkg-components'
import {
 Fragment, type ReactNode, useEffect, useMemo, useState
} from 'react'

import {
 EmptyState, PAGE_SIZE, Pager, StepFooter, type Tone
} from '../../product/import/shared'
import wizard from '../../product/import/styles.module.css'
import { MunicipalityField } from '../components/MunicipalityField'
import styles from './import.module.css'
import { RowEditor } from './RowEditor'
import { suppliersText } from './UploadStep'

type View = 'all' | 'new' | 'existing' | 'pending' | 'errors' | 'skipped'
const VIEWS: ReadonlyArray<{ id: View, label: string, filter: SupplierImportRowFilter, count: (summary: SupplierImportSummary) => number }> = [
  { id: 'all', label: 'Todos', filter: {}, count: summary => summary.totalRows },
  { id: 'new', label: 'Nuevos', filter: { kind: 'NEW' }, count: summary => summary.newRows },
  { id: 'existing', label: 'Ya son proveedores', filter: { kind: 'EXISTING' }, count: summary => summary.existingRows },
  { id: 'pending', label: 'Por decidir', filter: { state: 'NEEDS_DECISION' }, count: summary => summary.decisionRows },
  { id: 'errors', label: 'Con errores', filter: { state: 'BLOCKED' }, count: summary => summary.errorRows },
  { id: 'skipped', label: 'Se omiten', filter: { state: 'SKIPPED' }, count: summary => summary.skippedRows }
]
/** Municipios por responder a la vez: un archivo grande no convierte la pantalla en una lista de preguntas. */
const MAX_MUNICIPALITIES = 5
const CHANGE_LABEL: Record<string, string> = { ...Object.fromEntries(SUPPLIER_IMPORT_FIELDS.map(({ key, label }) => [key, label])), municipalityCode: 'Municipio' }

const statusOf = (row: SupplierImportRow): { label: string, tone: Tone } => {
  if (row.state === 'BLOCKED') {return { label: 'Con errores', tone: 'failed' }}
  if (row.state === 'NEEDS_DECISION') {return { label: row.kind === 'DUPLICATE_IN_FILE' ? 'Repetido' : 'Por decidir', tone: 'review' }}
  if (row.state === 'SKIPPED') {return { label: 'Se omite', tone: 'expired' }}
  if (row.action === 'CREATE') {return { label: 'Se creará', tone: 'success' }}
  return { label: row.kind === 'ARCHIVED' ? 'Se restaurará' : 'Se actualizará', tone: 'progress' }
}
/** Texto del botón que incluye la fila, según lo que ya existe. */
const INCLUDE_LABEL: Readonly<Record<SupplierImportRow['kind'], string>> = { NEW: 'Incluir', EXISTING: 'Actualizar', ARCHIVED: 'Restaurar', CUSTOMER_ONLY: 'Es mi proveedor', DUPLICATE_IN_FILE: 'Usar esta fila' }

const RowActions = ({ row, disabled, canUpdate, editing, onChange, onEdit }: { row: SupplierImportRow, disabled: boolean, canUpdate: boolean, editing: boolean, onChange: (change: SupplierImportRowChange) => void, onEdit: () => void }) => {
  const included = row.action !== 'SKIP'
  const creates = row.kind === 'NEW' || row.kind === 'DUPLICATE_IN_FILE'
  return (
    <div className={styles.actions}>
      {!included && (creates || canUpdate) && <button className={wizard.rowButton} disabled={disabled} type='button' onClick={() => onChange({ action: creates ? 'CREATE' : 'UPDATE' })}>{INCLUDE_LABEL[row.kind]}</button>}
      {row.state !== 'SKIPPED' && <button aria-expanded={editing} className={wizard.rowButton} disabled={disabled} type='button' onClick={onEdit}>{row.state === 'BLOCKED' ? 'Corregir' : 'Editar'}</button>}
      {row.state !== 'SKIPPED' && <button className={wizard.rowButton} disabled={disabled} type='button' onClick={() => onChange({ action: 'SKIP' })}>Omitir</button>}
    </div>
  )
}

/** Aviso con las respuestas que se aplican a todas las filas del mismo caso. */
const Question = ({ children, actions }: { children: ReactNode, actions: ReactNode }) => (
  <li className={styles.question}><Text size='sm'>{children}</Text><div className={styles.actions}>{actions}</div></li>
)

/** Paso 2: qué se crea, qué se actualiza y qué falta por decidir o corregir. */
export const ReviewStep = ({ job, canEdit, canUpdate, onBack, onNext }: { job: SupplierImportJob, canEdit: boolean, /** Puede cambiar proveedores que ya existen. */ canUpdate: boolean, onBack: () => void, onNext: () => void }) => {
  const [view, setView] = useState<View>('all')
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [failure, setFailure] = useState('')
  const mutations = useSupplierImportMutations()
  useEffect(() => {
    const timer = window.setTimeout(() => { setTerm(search); setPage(0) }, 280)
    return () => window.clearTimeout(timer)
  }, [search])
  const filter = useMemo(() => ({ ...VIEWS.find(({ id }) => id === view)?.filter, search: term }), [term, view])
  const list = useSupplierImportRows(job.id, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  // Resolver la última fila de una página la deja vacía: se vuelve a la última que existe.
  useEffect(() => {
    const last = Math.max(0, Math.ceil(list.total / PAGE_SIZE) - 1)
    if (!list.loading && page > last) {setPage(last)}
  }, [list.loading, list.total, page])

  const { summary } = job
  const disabled = !canEdit || mutations.saving
  const run = async (action: () => Promise<SupplierImportPayload>): Promise<boolean> => {
    setFailure('')
    const result = await action()
    if (!result.success) {setFailure(result.message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')}
    return result.success
  }
  const patch = (row: SupplierImportRow, change: SupplierImportRowChange) => run(() => mutations.updateRows(job.id, [{ id: row.id, ...change }]))
  const bulk = (target: SupplierImportRowFilter, change: SupplierImportRowChange) => () => { void run(() => mutations.bulkUpdate(job.id, target, change)) }
  const answer = (label: string, target: SupplierImportRowFilter, change: SupplierImportRowChange) => <Button className={styles.answer} disabled={disabled} type='button' onClick={bulk(target, change)}>{label}</Button>

  if (!summary) {return <Text role='status'>Cargando los proveedores…</Text>}
  const vat = (value: string): SupplierImportRowChange => ({ cells: [{ field: 'vatResponsible', value }] })
  const questions = [
    summary.vatPendingRows > 0 && (
      <Question key='vat' actions={<>{answer('Sí, son responsables', { vatPending: true }, vat('Sí'))}{answer('No son responsables', { vatPending: true }, vat('No'))}</>}>
        <strong>{suppliersText(summary.vatPendingRows)}</strong> con NIT no {summary.vatPendingRows === 1 ? 'dice' : 'dicen'} si {summary.vatPendingRows === 1 ? 'responde' : 'responden'} por IVA. Si lo dejas así, no podrás registrar IVA en sus facturas de compra.
      </Question>
    ),
    summary.existingRows > 0 && (
      <Question key='existing' actions={<>{canUpdate && answer('Actualizarlos', { kind: 'EXISTING' }, { action: 'UPDATE' })}{answer('Omitirlos', { kind: 'EXISTING' }, { action: 'SKIP' })}</>}>
        <strong>{suppliersText(summary.existingRows)}</strong> ya {summary.existingRows === 1 ? 'está' : 'están'} en tu directorio. {summary.existingRows === 1 ? 'Se omite salvo que lo actualices' : 'Se omiten salvo que los actualices'}; una celda vacía no borra lo guardado.
      </Question>
    ),
    summary.archivedRows > 0 && (
      <Question key='archived' actions={<>{canUpdate && answer('Restaurarlos', { kind: 'ARCHIVED' }, { action: 'UPDATE' })}{answer('Omitirlos', { kind: 'ARCHIVED' }, { action: 'SKIP' })}</>}>
        <strong>{suppliersText(summary.archivedRows)}</strong> {summary.archivedRows === 1 ? 'está archivado' : 'están archivados'}.
      </Question>
    ),
    summary.customerRows > 0 && (
      <Question key='customers' actions={<>{canUpdate && answer('También son proveedores', { kind: 'CUSTOMER_ONLY' }, { action: 'UPDATE' })}{answer('Omitirlos', { kind: 'CUSTOMER_ONLY' }, { action: 'SKIP' })}</>}>
        <strong>{formatNumber(summary.customerRows)}</strong> {summary.customerRows === 1 ? 'ya es tu cliente' : 'ya son tus clientes'}.
      </Question>
    ),
    ...summary.unresolvedMunicipalities.slice(0, MAX_MUNICIPALITIES).map(({ name, rows }, index) => (
      <Question key={`municipality-${name}`} actions={<>
        <div className={styles.municipality}>
          <MunicipalityField id={`import-municipality-${index}`} title='Elige el municipio' value='' onBlur={() => undefined} onChange={code => { if (code && !disabled) {bulk({ municipality: name }, { municipalityCode: code })()} }} />
        </div>
        {answer('Dejarlo vacío', { municipality: name }, { cells: [{ field: 'municipality', value: '' }] })}
      </>}>
        No supimos qué municipio es <strong>«{name}»</strong> ({suppliersText(rows)}).
      </Question>
    )),
    summary.unresolvedMunicipalities.length > MAX_MUNICIPALITIES && (
      <Question key='more-municipalities' actions={null}>Hay {formatNumber(summary.unresolvedMunicipalities.length - MAX_MUNICIPALITIES)} municipios más por resolver: aparecen a medida que respondes.</Question>
    )
  ].filter(Boolean)
  const ready = summary.toCreate + summary.toUpdate
  const left = summary.errorRows + summary.decisionRows

  return (
    <div className={wizard.panel}>
      {questions.length > 0 && <ul aria-label='Preguntas sobre el archivo' className={styles.questions}>{questions}</ul>}
      {failure && <div className={wizard.alert} role='alert'><Text>{failure}</Text></div>}

      <div className={wizard.toolbar}>
        <div aria-label='Filtrar proveedores' className={wizard.chips} role='group'>
          {VIEWS.filter(({ id, count }) => id === 'all' || id === view || count(summary) > 0).map(({ id, label, count }) => (
            <button aria-pressed={view === id} className={wizard.chip} key={id} type='button' onClick={() => { setView(id); setPage(0); setEditing(null) }}>{label} · {formatNumber(count(summary))}</button>
          ))}
        </div>
        <input aria-label='Buscar por nombre o documento' className={wizard.search} placeholder='Buscar por nombre o documento' type='search' value={search} onChange={event => setSearch(event.target.value)} />
      </div>

      {list.errorMessage && <div className={wizard.alert} role='alert'><Text>{list.errorMessage}</Text></div>}
      {!list.loading && list.items.length === 0 && !list.errorMessage
        ? <EmptyState title='No hay proveedores en esta vista'>Cambia el filtro o la búsqueda.</EmptyState>
        : (
          <div aria-busy={list.loading || mutations.saving} className={wizard.tableWrap}>
            <table className={wizard.table}>
              <thead><tr><th scope='col'>Fila</th><th scope='col'>Proveedor</th><th scope='col'>Contacto</th><th scope='col'>Qué pasará</th><th scope='col'>Acciones</th></tr></thead>
              <tbody>
                {list.items.map(row => {
                  const status = statusOf(row)
                  const place = row.municipalityLabel ?? row.cells.municipality
                  return (
                    <Fragment key={row.id}>
                      <tr className={row.state === 'SKIPPED' ? wizard.rowSkipped : undefined}>
                        <td className={wizard.numeric}>{row.rowNumber}</td>
                        <td>
                          <div className={styles.identity}>
                            <strong>{row.cells.tradeName ?? row.cells.name ?? row.match?.name ?? 'Sin nombre'}</strong>
                            {row.cells.tradeName && row.cells.name && <span>{row.cells.name}</span>}
                            <span>{row.document ?? row.cells.docNumber ?? 'Sin documento'}{row.personKind ? ` · ${row.personKind === 'JURIDICA' ? 'Jurídica' : 'Natural'}` : ''}</span>
                          </div>
                        </td>
                        <td>
                          <div className={styles.identity}>
                            {[row.cells.contactName, row.cells.phone, row.cells.email, place].filter(Boolean).map(value => <span key={value}>{value}</span>)}
                          </div>
                        </td>
                        <td>
                          <StatusTag label={status.label} size='sm' tone={status.tone} />
                          {row.state === 'READY' && row.changes.length > 0 && (
                            <ul className={wizard.issues}>
                              {row.changes.map(change => <li className={wizard.issue} key={change.field}>{CHANGE_LABEL[change.field] ?? change.field}: {change.from ? <><s>{change.from}</s> → </> : ''}{change.field === 'municipalityCode' ? row.municipalityLabel ?? change.to : change.to}</li>)}
                            </ul>
                          )}
                          {(row.state !== 'SKIPPED' || row.issues.some(({ code }) => code === 'NO_CHANGES')) && row.issues.length > 0 && (
                            <ul className={wizard.issues}>
                              {row.issues.map(issue => <li className={`${wizard.issue} ${issue.level === 'ERROR' ? wizard.issueError : ''}`} key={issue.code + String(issue.field)}>{issue.message}</li>)}
                            </ul>
                          )}
                        </td>
                        <td><RowActions canUpdate={canUpdate} disabled={disabled} editing={editing === row.id} row={row} onChange={change => { setEditing(null); void patch(row, change) }} onEdit={() => setEditing(current => current === row.id ? null : row.id)} /></td>
                      </tr>
                      {editing === row.id && (
                        <tr>
                          <td colSpan={5}><RowEditor row={row} saving={mutations.saving} onCancel={() => setEditing(null)} onSave={change => { void patch(row, change).then(ok => { if (ok) {setEditing(null)} }) }} /></td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      <Pager loading={list.loading} page={page} total={list.total} onPage={setPage} />
      <StepFooter
        hint={ready === 0 ? 'Todavía no hay proveedores listos para guardar.' : left > 0 ? `${suppliersText(left)} sin resolver: puedes seguir y guardar solo los demás.` : ''}
        nextDisabled={ready === 0 || mutations.saving}
        onBack={onBack}
        onNext={onNext}
      />
    </div>
  )
}
