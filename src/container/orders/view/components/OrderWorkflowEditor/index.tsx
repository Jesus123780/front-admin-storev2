'use client'

import {
  OrderWorkflowError,
  type OrderWorkflowStatus,
  useOrderWorkflow,
  useOrderWorkflowActions
} from 'npm-pkg-hook'
import { Button } from 'pkg-components'
import React, {
  useContext, useEffect, useId, useMemo, useState
} from 'react'

import { Context } from '@/context/Context'

import {
  hasTransition, sameDraft, toDraft, toggleLocked, toggleTransition, toInput, type WorkflowDraft
} from './draft'
import styles from './styles.module.css'

type Tab = 'statuses' | 'workflow'

/**
 * Store statuses and their internal workflow (Jira-style).
 *  - INTERNAL statuses (system ESPERA…LISTOS and the store's own) are operational:
 *    the store creates them, orders them and decides which can follow which.
 *  - FINANCIAL statuses (CONCLUIDA, RECHAZADA, and the derived DEVUELTAS) move money
 *    and accounting: read-only here, governed by sales, refunds and cancellations.
 */
export function OrderWorkflowEditor () {
  const [tab, setTab] = useState<Tab>('statuses')
  const { workflow, loading, error, refetch } = useOrderWorkflow()
  const baseId = useId()

  const internal = useMemo(() => workflow?.statuses.filter(s => s.category === 'INTERNAL') ?? [], [workflow])
  const financial = useMemo(() => workflow?.statuses.filter(s => s.category === 'FINANCIAL') ?? [], [workflow])

  if (error && !workflow) {
    return (
      <div className={styles.root} role="alert">
        <p>No fue posible cargar los estados: {error.message}</p>
        <Button onClick={() => { void refetch() }} type="button">Reintentar</Button>
      </div>
    )
  }
  if (!workflow) {return <div className={styles.root} aria-busy="true"><p className={styles.muted}>{loading ? 'Cargando estados…' : 'Sin datos.'}</p></div>}

  const tabs: Array<{ id: Tab; label: string }> = [{ id: 'statuses', label: 'Estados' }, { id: 'workflow', label: 'Flujo' }]

  return (
    <div className={styles.root}>
      <div className={styles.tabs} role="tablist" aria-label="Configuración de estados">
        {tabs.map(t => (
          <button
            key={t.id}
            id={`${baseId}-tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={tab === t.id ? `${baseId}-panel-${t.id}` : undefined}
            tabIndex={tab === t.id ? 0 : -1}
            className={styles.tab}
            onClick={() => setTab(t.id)}
            onKeyDown={event => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {setTab(tab === 'statuses' ? 'workflow' : 'statuses')}
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id={`${baseId}-panel-${tab}`} role="tabpanel" aria-labelledby={`${baseId}-tab-${tab}`}>
        {tab === 'statuses'
          ? <StatusesPanel internal={internal} financial={financial} workflowEnabled={workflow.enabled} />
          : <WorkflowPanel key={workflow.version} internal={internal} workflow={workflow} onReload={() => { void refetch() }} />}
      </div>
    </div>
  )
}

const useNotify = () => {
  const { sendNotification } = useContext(Context)

  return (title: string, description: string, backgroundColor: 'success' | 'error' | 'warning') =>
    sendNotification({ title, description, backgroundColor })
}
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'Intenta nuevamente.'

const Swatch = ({ status }: { status: Pick<OrderWorkflowStatus, 'backgroundColor' | 'color'> }) => (
  <span className={styles.swatch} aria-hidden="true" style={{ background: status.backgroundColor ?? status.color ?? 'var(--color-neutral-gray)' }} />
)

function StatusesPanel ({ internal, financial, workflowEnabled }: { internal: OrderWorkflowStatus[]; financial: OrderWorkflowStatus[]; workflowEnabled: boolean }) {
  const notify = useNotify()
  const actions = useOrderWorkflowActions()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState('#2563eb')
  const [editing, setEditing] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const formId = useId()

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) {return}
    try {
      await actions.createStatus({ name: name.trim(), description: description.trim() || null, backgroundColor: color, color: '#ffffff' })
      notify('Estado creado', `${name.trim().toUpperCase()} quedó como estado interno al final del tablero.`, 'success')
      setName('')
      setDescription('')
    } catch (error) { notify('No se creó el estado', messageOf(error), 'error') }
  }

  const move = async (index: number, delta: -1 | 1) => {
    const ids = internal.map(s => s.idStatus)
    const target = index + delta
    if (target < 0 || target >= ids.length) {return
    ;}[ids[index], ids[target]] = [ids[target], ids[index]]
    try { await actions.reorderStatuses(ids) } catch (error) { notify('No se reordenó', messageOf(error), 'error') }
  }

  const remove = async (status: OrderWorkflowStatus) => {
    setConfirmDelete(null)
    try {
      await actions.deleteStatus(status.idStatus)
      notify('Estado eliminado', `${status.name} ya no aparece en el tablero ni en el flujo.`, 'success')
    } catch (error) { notify('No se eliminó el estado', messageOf(error), 'error') }
  }

  return (
    <div className={styles.panel}>
      <form className={styles.createForm} onSubmit={event => { void create(event) }} aria-labelledby={`${formId}-title`}>
        <h3 id={`${formId}-title`} className={styles.sectionTitle}>Nuevo estado interno</h3>
        <p className={styles.muted}>Los estados que creas son operativos: no mueven dinero ni contabilidad.</p>
        <div className={styles.createRow}>
          <label className={styles.field}>
            <span>Nombre</span>
            <input className={styles.input} value={name} onChange={e => setName(e.target.value)} maxLength={40} required placeholder="Ej. EMPACANDO" />
          </label>
          <label className={styles.field}>
            <span>Descripción</span>
            <input className={styles.input} value={description} onChange={e => setDescription(e.target.value)} maxLength={180} placeholder="Opcional" />
          </label>
          <label className={styles.fieldColor}>
            <span>Color</span>
            <input type="color" className={styles.color} value={color} onChange={e => setColor(e.target.value)} />
          </label>
          <Button disabled={!name.trim() || actions.loading} loading={actions.loading} primary type="submit">Crear</Button>
        </div>
      </form>

      <section aria-labelledby={`${formId}-internal`}>
        <h3 id={`${formId}-internal`} className={styles.sectionTitle}>Internos <span className={styles.muted}>· orden del tablero</span></h3>
        <ol className={styles.list}>
          {internal.map((status, index) => (
            <li key={status.idStatus} className={styles.row}>
              {editing === status.idStatus
                ? <StatusEditRow status={status} onDone={() => setEditing(null)} />
                : (
                  <>
                    <Swatch status={status} />
                    <div className={styles.rowText}>
                      <strong>{status.name}</strong>
                      {status.description && <span className={styles.muted}>{status.description}</span>}
                    </div>
                    <span className={status.custom ? styles.tagCustom : styles.tagSystem}>{status.custom ? 'Propio' : 'Sistema'}</span>
                    {workflowEnabled && status.locked && <span className={styles.tagLocked}>Final</span>}
                    <div className={styles.rowActions}>
                      <button type="button" className={styles.iconButton} disabled={index === 0 || actions.loading} onClick={() => { void move(index, -1) }} aria-label={`Subir ${status.name}`}>↑</button>
                      <button type="button" className={styles.iconButton} disabled={index === internal.length - 1 || actions.loading} onClick={() => { void move(index, 1) }} aria-label={`Bajar ${status.name}`}>↓</button>
                      <button type="button" className={styles.linkButton} onClick={() => setEditing(status.idStatus)}>Editar</button>
                      {status.custom && (confirmDelete === status.idStatus
                        ? (
                          <span className={styles.confirm} role="group" aria-label={`Confirmar eliminación de ${status.name}`}>
                            <button type="button" className={styles.dangerButton} onClick={() => { void remove(status) }}>Eliminar</button>
                            <button type="button" className={styles.linkButton} onClick={() => setConfirmDelete(null)}>Cancelar</button>
                          </span>
                        )
                        : <button type="button" className={styles.linkButton} onClick={() => setConfirmDelete(status.idStatus)}>Eliminar</button>)}
                    </div>
                  </>
                )}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby={`${formId}-financial`} className={styles.financialBox}>
        <h3 id={`${formId}-financial`} className={styles.sectionTitle}>Financieros <span className={styles.muted}>· afectan la contabilidad</span></h3>
        <p className={styles.muted}>
          Se gestionan con las ventas, devoluciones y cancelaciones: no se crean, editan ni bloquean aquí.
          DEVUELTAS es una columna derivada de las devoluciones confirmadas.
        </p>
        <ul className={styles.list}>
          {financial.map(status => (
            <li key={status.idStatus} className={styles.row}>
              <Swatch status={status} />
              <div className={styles.rowText}><strong>{status.name}</strong></div>
              <span className={styles.tagFinancial}>Financiero</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function StatusEditRow ({ status, onDone }: { status: OrderWorkflowStatus; onDone: () => void }) {
  const notify = useNotify()
  const actions = useOrderWorkflowActions()
  const [name, setName] = useState(status.name)
  const [description, setDescription] = useState(status.description ?? '')
  const [color, setColor] = useState(status.backgroundColor ?? '#2563eb')

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      await actions.updateStatus(status.idStatus, {
        ...(status.custom ? { name: name.trim() } : {}),
        description: description.trim() || null,
        backgroundColor: color
      })
      notify('Estado actualizado', `${status.custom ? name.trim().toUpperCase() : status.name} se guardó.`, 'success')
      onDone()
    } catch (error) { notify('No se actualizó el estado', messageOf(error), 'error') }
  }

  return (
    <form className={styles.editRow} onSubmit={event => { void save(event) }}>
      <label className={styles.field}>
        <span>Nombre{!status.custom && ' (del sistema, no editable)'}</span>
        <input className={styles.input} value={name} onChange={e => setName(e.target.value)} disabled={!status.custom} maxLength={40} required />
      </label>
      <label className={styles.field}>
        <span>Descripción</span>
        <input className={styles.input} value={description} onChange={e => setDescription(e.target.value)} maxLength={180} />
      </label>
      <label className={styles.fieldColor}>
        <span>Color</span>
        <input type="color" className={styles.color} value={color} onChange={e => setColor(e.target.value)} />
      </label>
      <div className={styles.rowActions}>
        <Button disabled={actions.loading} onClick={onDone} type="button">Cancelar</Button>
        <Button disabled={actions.loading || !name.trim()} loading={actions.loading} primary type="submit">Guardar</Button>
      </div>
    </form>
  )
}

function WorkflowPanel ({ internal, workflow, onReload }: {
  internal: OrderWorkflowStatus[]
  workflow: Parameters<typeof toDraft>[0]
  onReload: () => void
}) {
  const notify = useNotify()
  const actions = useOrderWorkflowActions()
  const initial = useMemo(() => toDraft(workflow), [workflow])
  const [draft, setDraft] = useState<WorkflowDraft>(initial)
  useEffect(() => { setDraft(initial) }, [initial])
  const ids = internal.map(s => s.idStatus)
  const dirty = !sameDraft(draft, initial)
  // With the workflow on, a non-final status without exits traps its orders (only financial flows remain).
  const deadEnds = draft.enabled
    ? internal.filter(s => !draft.locked.has(s.idStatus) && !ids.some(to => hasTransition(draft, s.idStatus, to)))
    : []

  const save = async () => {
    try {
      await actions.saveWorkflow(toInput(draft, ids))
      notify('Flujo guardado', draft.enabled ? 'El tablero ya aplica el flujo de la tienda.' : 'Flujo desactivado: los estados internos se mueven libremente.', 'success')
    } catch (error) {
      if (error instanceof OrderWorkflowError && error.code === 'WORKFLOW_VERSION_CONFLICT') {
        notify('Flujo modificado por otra sesión', 'Cargamos la versión actual; revisa y vuelve a guardar.', 'warning')
        onReload()
        return
      }
      notify('No se guardó el flujo', messageOf(error), 'error')
    }
  }

  return (
    <div className={styles.panel}>
      <label className={styles.switchRow}>
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={e => setDraft({ ...draft, enabled: e.target.checked })}
        />
        <span>
          <strong>Aplicar flujo interno en el tablero</strong>
          <span className={styles.muted}>
            Apagado, las órdenes pasan entre estados internos sin restricción. Encendido, solo siguen las transiciones marcadas.
          </span>
        </span>
      </label>

      {deadEnds.length > 0 && (
        <p className={styles.warning} role="status">
          Sin salida: {deadEnds.map(s => s.name).join(', ')}. Las órdenes en {deadEnds.length === 1 ? 'ese estado' : 'esos estados'} solo
          podrán concluirse o cancelarse. Marca a dónde pueden pasar o decláralos «Estado final».
        </p>
      )}

      <p className={styles.note}>
        CONCLUIDA y RECHAZADA no forman parte del flujo: siempre se alcanzan con el cobro o la cancelación de la venta.
      </p>

      <ul className={styles.flowList} aria-disabled={!draft.enabled}>
        {internal.map(from => {
          const locked = draft.locked.has(from.idStatus)
          return (
            <li key={from.idStatus} className={styles.flowCard} data-locked={locked}>
              <div className={styles.flowHead}>
                <Swatch status={from} />
                <strong>{from.name}</strong>
                <label className={styles.lockToggle}>
                  <input type="checkbox" checked={locked} disabled={!draft.enabled} onChange={() => setDraft(toggleLocked(draft, from.idStatus))} />
                  Estado final
                </label>
              </div>
              {locked
                ? <p className={styles.muted}>Final: las órdenes en {from.name} no pueden pasar a otro estado interno.</p>
                : (
                  <fieldset className={styles.targets} disabled={!draft.enabled}>
                    <legend className={styles.muted}>Puede pasar a:</legend>
                    {internal.filter(to => to.idStatus !== from.idStatus).map(to => (
                      <label key={to.idStatus} className={styles.target}>
                        <input
                          type="checkbox"
                          checked={hasTransition(draft, from.idStatus, to.idStatus)}
                          onChange={() => setDraft(toggleTransition(draft, from.idStatus, to.idStatus))}
                        />
                        {to.name}
                      </label>
                    ))}
                  </fieldset>
                )}
            </li>
          )
        })}
      </ul>

      <div className={styles.footer}>
        <span className={styles.muted} aria-live="polite">{dirty ? 'Cambios sin guardar' : `Versión ${draft.version}`}</span>
        <Button disabled={!dirty || actions.loading} onClick={() => setDraft(initial)} type="button">Descartar</Button>
        <Button disabled={!dirty || actions.loading} loading={actions.loading} onClick={() => { void save() }} primary type="button">Guardar flujo</Button>
      </div>
    </div>
  )
}
