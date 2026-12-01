'use client'

import {
  OrderWorkflowError,
  type OrderWorkflowStatus,
  useOrderWorkflow,
  useOrderWorkflowActions
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, CheckboxCube, getGlobalStyle, Icon, SortableList, Tag, Text, ToggleSwitch
} from 'pkg-components'
import React, {
  useContext, useEffect, useId, useMemo, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../../../context/AccessContext'
import {
  flowProblems, hasTransition, linearDraft, sameDraft, toDraft, toggleLocked, toggleTransition, toInput, type WorkflowDraft
} from './draft'
import styles from './styles.module.css'

type Tab = 'statuses' | 'workflow'

/**
 * Store statuses and their internal workflow (Jira-style).
 *  - INTERNAL statuses (the seeded ESPERA…LISTOS and the ones it creates) belong to the store:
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
  /** Statuses the stored workflow refers to (transition in/out or final), even while it is off. */
  const inFlow = useMemo(() => {
    const ids = new Set<string>()
    for (const t of workflow?.transitions ?? []) { ids.add(t.fromStatusId); ids.add(t.toStatusId) }
    for (const s of workflow?.statuses ?? []) { if (s.locked) { ids.add(s.idStatus) } }
    return ids
  }, [workflow])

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
          ? <StatusesPanel internal={internal} financial={financial} workflowEnabled={workflow.enabled} inFlow={inFlow} />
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

function StatusesPanel ({ internal, financial, workflowEnabled, inFlow }: { internal: OrderWorkflowStatus[]; financial: OrderWorkflowStatus[]; workflowEnabled: boolean; inFlow: ReadonlySet<string> }) {
  const notify = useNotify()
  const actions = useOrderWorkflowActions()
  const { canOperation } = useAccess()
  const canCreate = canOperation('createOrderStatusType')
  const canEdit = canOperation('updateOrderStatusType')
  const canReorder = canOperation('updateOrderStatusPriorities')
  const canDelete = canOperation('deleteOrderStatusType')
  /** Status waiting for the inline "¿Eliminar?" confirmation. */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  // Only store-created, operational statuses outside the workflow; the server also refuses any with orders.
  const isDeletable = (status: OrderWorkflowStatus) =>
    status.custom && status.category === 'INTERNAL' && !inFlow.has(status.idStatus)
  const remove = async (status: OrderWorkflowStatus) => {
    try {
      await actions.deleteStatus(status.idStatus)
      notify('Estado eliminado', `${status.name} ya no aparece en el tablero.`, 'success')
    } catch (error) {
      notify('No se eliminó el estado', messageOf(error), 'error')
    } finally {
      setConfirmDelete(null)
    }
  }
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
                : confirmDelete === status.idStatus
                  ? (
                    <div className={styles.confirmRow} role="group" aria-label={`Confirmar eliminación de ${status.name}`}>
                      <span>¿Eliminar <strong>{status.name}</strong>? Su columna desaparece del tablero.</span>
                      <div className={styles.rowActions}>
                        <button type="button" className={styles.linkButton} onClick={() => setConfirmDelete(null)} disabled={actions.loading}>Cancelar</button>
                        <button type="button" className={styles.dangerButton} onClick={() => { void remove(status) }} disabled={actions.loading}>
                          {actions.loading ? 'Eliminando…' : 'Eliminar'}
                        </button>
                      </div>
                    </div>
                    )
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
                      {canDelete && isDeletable(status) && (
                        <button
                          type="button"
                          className={styles.iconButton}
                          onClick={() => setConfirmDelete(status.idStatus)}
                          disabled={actions.loading}
                          aria-label={`Eliminar ${status.name}`}
                          title="Eliminar (no está en el flujo ni afecta la contabilidad)"
                        >
                          <Icon color={getGlobalStyle('--color-icons-primary')} icon="IconDelete" size={18} />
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
  const stepId = useId()
  const initial = useMemo(() => toDraft(workflow), [workflow])
  const [draft, setDraft] = useState<WorkflowDraft>(initial)
  useEffect(() => { setDraft(initial) }, [initial])
  const ids = internal.map(s => s.idStatus)
  const dirty = !sameDraft(draft, initial)
  // Only stuck steps are a problem: every step can be reached by moving the sale from CONCLUIDA.
  const { stuck } = flowProblems(draft, ids)
  const problems = stuck.size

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
      <ToggleSwitch
        checked={draft.enabled}
        label={draft.enabled ? 'Paso a paso: tú decides el camino de las órdenes' : 'Libre: cualquier orden se mueve a cualquier columna'}
        onChange={enabled => setDraft({ ...draft, enabled })}
        size="small"
      />

      {draft.enabled && (
        <>
          <div className={styles.stepHeader}>
            <Text as="h3" size="md" weight={700}>Dibuja el camino</Text>
            <div className={styles.quickActions}>
              <Button type="button" padding="6px 12px" fontSize="0.75rem" border="gray" iconName="IconArrowRight" iconSize={14} onClick={() => setDraft(linearDraft(draft, ids))}>
                Usar el orden del tablero
              </Button>
              <Button type="button" padding="6px 12px" fontSize="0.75rem" border="none" onClick={() => setDraft({ ...draft, transitions: new Set(), locked: new Set() })}>
                Empezar de cero
              </Button>
            </div>
          </div>
          <Text as="p" size="sm" color="gray-dark">
            Toca las columnas a las que puede ir la orden y marca «Aquí termina» en la última.
            Cobrar o cancelar la venta siempre se puede, no hace falta marcarlo.
          </Text>
          <Text as="p" size="sm" color="gray-dark">Las ventas llegan al tablero en CONCLUIDA; desde ahí puedes moverlas a cualquier paso.</Text>
          {problems > 0
            ? <AlertInfo type="warning" size="sm" role="status" message={problems === 1 ? 'Hay 1 paso por revisar (abajo, con aviso).' : `Hay ${problems} pasos por revisar (abajo, con aviso).`} />
            : <AlertInfo type="info" size="sm" role="status" message="El camino está completo: ninguna orden se queda atascada." />}

          <ol className={styles.steps}>
            {internal.map((from, index) => {
              const finish = draft.locked.has(from.idStatus)
              const isStuck = stuck.has(from.idStatus)
              return (
                <li key={from.idStatus} className={styles.step} data-problem={isStuck}>
                  <div className={styles.stepHead}>
                    <Tag size="xs" variant="solid" color="white" backgroundColor="black" rounded="full" label={String(index + 1)} />
                    <Swatch status={from} />
                    <Text as="strong" size="sm" weight={700}>{from.name}</Text>
                    <span className={styles.finishToggle}>
                      <CheckboxCube
                        id={`${stepId}-finish-${from.idStatus}`}
                        size="sm"
                        checked={finish}
                        label="Aquí termina"
                        onChange={() => setDraft(toggleLocked(draft, from.idStatus))}
                      />
                    </span>
                  </div>
                  {finish
                    ? <Text as="p" size="xs" color="gray-dark">Desde {from.name} ya no pasa a otra columna; solo se cobra o se cancela.</Text>
                    : (
                      <div className={styles.chips} role="group" aria-label={`Después de ${from.name} puede ir a`}>
                        <Text size="xs" color="gray-dark">Después puede ir a →</Text>
                        {internal.filter(to => to.idStatus !== from.idStatus).map(to => {
                          const on = hasTransition(draft, from.idStatus, to.idStatus)
                          return (
                            <Button
                              key={to.idStatus}
                              type="button"
                              padding="4px 12px"
                              fontSize="0.75rem"
                              borderRadius="999px"
                              primary={on}
                              border={on ? undefined : 'gray'}
                              iconName={on ? 'IconMiniCheck' : undefined}
                              iconSize={12}
                              aria-pressed={on}
                              onClick={() => setDraft(toggleTransition(draft, from.idStatus, to.idStatus))}
                            >
                              {to.name}
                            </Button>
                          )
                        })}
                      </div>
                      )}
                  {isStuck && <AlertInfo type="error" size="sm" message="Las órdenes se quedan atascadas aquí: elige a dónde pueden ir o marca «Aquí termina»." />}
                </li>
              )
            })}
          </ol>
        </>
      )}

      <div className={styles.footer}>
        <span className={styles.muted} aria-live="polite">{dirty ? 'Cambios sin guardar' : `Versión ${draft.version}`}</span>
        <Button disabled={!dirty || actions.loading} onClick={() => setDraft(initial)} type="button">Descartar</Button>
        <Button disabled={!dirty || actions.loading} loading={actions.loading} onClick={() => { void save() }} primary type="button">Guardar flujo</Button>
      </div>
    </div>
  )
}
