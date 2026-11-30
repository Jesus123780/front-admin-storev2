'use client'

import {
  OrderWorkflowError,
  type OrderWorkflowStatus,
  useOrderWorkflow,
  useOrderWorkflowActions
} from 'npm-pkg-hook'
import {
  Button, getGlobalStyle, Icon, SortableList
} from 'pkg-components'
import React, {
  useContext, useEffect, useId, useMemo, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../../../context/AccessContext'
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
  const { canOperation } = useAccess()
  const canCreate = canOperation('createOrderStatusType')
  const canEdit = canOperation('updateOrderStatusType')
  const canReorder = canOperation('updateOrderStatusPriorities')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState('#2563eb')
  const [editing, setEditing] = useState<string | null>(null)
  /** Order shown while a reorder is being saved (rolled back if it fails). */
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null)
  const formId = useId()

  const ordered = useMemo(() => {
    if (!pendingOrder) { return internal }
    const rank = new Map(pendingOrder.map((id, index) => [id, index]))
    return [...internal].sort((a, b) => (rank.get(a.idStatus) ?? 0) - (rank.get(b.idStatus) ?? 0))
  }, [internal, pendingOrder])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) { return }
    try {
      await actions.createStatus({ name: name.trim(), description: description.trim() || null, backgroundColor: color, color: '#ffffff' })
      notify('Estado creado', `${name.trim().toUpperCase()} quedó como estado interno al final del tablero.`, 'success')
      setName('')
      setDescription('')
      setCreating(false)
    } catch (error) { notify('No se creó el estado', messageOf(error), 'error') }
  }

  const reorder = async (ids: string[]) => {
    setPendingOrder(ids)
    try {
      await actions.reorderStatuses(ids)
    } catch (error) {
      notify('No se reordenó', messageOf(error), 'error')
    } finally {
      setPendingOrder(null)
    }
  }
  const move = (index: number, delta: -1 | 1) => {
    const ids = ordered.map(s => s.idStatus)
    const target = index + delta
    if (target < 0 || target >= ids.length) { return }
    const [moved] = ids.splice(index, 1)
    ids.splice(target, 0, moved)
    void reorder(ids)
  }

  return (
    <div className={styles.panel}>
      <section aria-labelledby={`${formId}-internal`}>
        <div className={styles.sectionHead}>
          <h3 id={`${formId}-internal`} className={styles.sectionTitle}>Estados internos <span className={styles.muted}>· orden de las columnas</span></h3>
          {canCreate && !creating && (
            <button type="button" className={styles.addButton} onClick={() => setCreating(true)} aria-expanded={false} aria-controls={`${formId}-create`}>+ Nuevo estado</button>
          )}
        </div>

        {creating && (
          <form id={`${formId}-create`} className={styles.createForm} onSubmit={event => { void create(event) }} aria-label="Nuevo estado interno">
            <div className={styles.createRow}>
              <label className={styles.field}>
                <span>Nombre</span>
                <input className={styles.input} value={name} onChange={e => setName(e.target.value)} maxLength={40} required placeholder="Ej. EMPACANDO" autoFocus />
              </label>
              <label className={styles.field}>
                <span>Descripción</span>
                <input className={styles.input} value={description} onChange={e => setDescription(e.target.value)} maxLength={180} placeholder="Opcional" />
              </label>
              <label className={styles.fieldColor}>
                <span>Color</span>
                <input type="color" className={styles.color} value={color} onChange={e => setColor(e.target.value)} />
              </label>
              <Button disabled={actions.loading} onClick={() => setCreating(false)} type="button">Cancelar</Button>
              <Button disabled={!name.trim() || actions.loading} loading={actions.loading} primary type="submit">Crear</Button>
            </div>
            <p className={styles.muted}>Es operativo: no mueve dinero ni contabilidad. Se agrega al final de los estados internos.</p>
          </form>
        )}

        <SortableList<OrderWorkflowStatus>
          items={ordered}
          getId={s => s.idStatus}
          disabled={!canReorder || actions.loading || pendingOrder !== null}
          onReorder={ids => { void reorder(ids) }}
          ariaLabel="Estados internos en el orden del tablero"
          handleLabel={s => `Reordenar ${s.name}`}
          renderItem={(status, { handle, index }) => (
            <div className={styles.row}>
              {editing === status.idStatus
                ? <StatusEditRow status={status} onDone={() => setEditing(null)} />
                : (
                  <>
                    {canReorder ? handle : <span className={styles.handleSpacer} aria-hidden="true" />}
                    <Swatch status={status} />
                    <div className={styles.rowText}>
                      <strong>{status.name}</strong>
                      {status.description && <span className={styles.muted}>{status.description}</span>}
                    </div>
                    <span className={status.custom ? styles.tagCustom : styles.tagSystem}>{status.custom ? 'Propio' : 'Sistema'}</span>
                    {workflowEnabled && status.locked && <span className={styles.tagLocked}>Final</span>}
                    <div className={styles.rowActions}>
                      {canReorder && (
                        <>
                          <button type="button" className={styles.iconButton} disabled={index === 0 || actions.loading} onClick={() => move(index, -1)} aria-label={`Subir ${status.name}`}>↑</button>
                          <button type="button" className={styles.iconButton} disabled={index === ordered.length - 1 || actions.loading} onClick={() => move(index, 1)} aria-label={`Bajar ${status.name}`}>↓</button>
                        </>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className={styles.iconButton}
                          onClick={() => setEditing(status.idStatus)}
                          aria-label={`Editar ${status.name}`}
                          title="Editar"
                        >
                          <Icon color={getGlobalStyle('--color-icons-primary')} icon="IconEdit" size={18} />
                        </button>
                      )}
                    </div>
                  </>
                  )}
            </div>
          )}
        />
      </section>

      <section aria-labelledby={`${formId}-financial`} className={styles.financialBox}>
        <h3 id={`${formId}-financial`} className={styles.sectionTitle}>Financieros <span className={styles.muted}>· afectan dinero y contabilidad</span></h3>
        <p className={styles.muted}>
          Se gestionan con cobros, devoluciones y cancelaciones: no se crean, editan, reordenan ni bloquean aquí.
          DEVUELTAS es una columna calculada a partir de las devoluciones confirmadas.
        </p>
        <ul className={styles.list}>
          {financial.map(status => (
            <li key={status.idStatus} className={styles.row}>
              <span className={styles.handleSpacer} aria-hidden="true" />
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
  // A status nobody can enter from another internal one (only reachable from CONCLUIDA).
  const unreachable = draft.enabled
    ? internal.slice(1).filter(s => !ids.some(from => hasTransition(draft, from, s.idStatus)))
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
      {unreachable.length > 0 && (
        <p className={styles.warning} role="status">
          Sin entrada: {unreachable.map(s => s.name).join(', ')}. Ningún estado interno lleva a {unreachable.length === 1 ? 'él' : 'ellos'};
          solo se llega desde CONCLUIDA. Márcalo como destino en el estado anterior.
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
