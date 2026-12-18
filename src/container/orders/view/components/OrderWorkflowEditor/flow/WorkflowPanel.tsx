'use client'

import {
  OrderWorkflowError,
  type OrderWorkflowStatus,
  useOrderWorkflowActions
} from 'npm-pkg-hook'
import { Button, ToggleSwitch } from 'pkg-components'
import React, {
  useCallback, useContext, useEffect, useMemo, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../../../../context/AccessContext'
import {
  sameDraft, toDraft, toggleLocked, toggleTransition, toInput, type WorkflowDraft
} from '../draft'
import {
  flowChanges, flowIssues, type FlowMode, modeOf, orderedDraft
} from '../flow-rules'
import styles from './flow.module.css'
import { FlowIcon } from './FlowIcon'
import { FlowIssues } from './FlowIssues'
import { FlowModePicker } from './FlowModePicker'
import { FlowSimulator } from './FlowSimulator'
import { FlowStages } from './FlowStages'

const HELP_KEY = 'orders.workflow.help.v1'

interface Props {
  internal: OrderWorkflowStatus[]
  workflow: Parameters<typeof toDraft>[0]
  onReload: () => void
  /** Opens the "Estados" tab (create, rename, reorder stages). */
  onEditStages: () => void
}

/**
 * Order flow editor: one decision (how orders move), the resulting path (editable in place)
 * and a sandbox to try it, side by side. Presentation only: rules live in flow-rules.ts,
 * persistence in useOrderWorkflowActions (version-checked by the server).
 */
export function WorkflowPanel ({ internal, workflow, onReload, onEditStages }: Props) {
  const { sendNotification } = useContext(Context)
  const actions = useOrderWorkflowActions()
  const { canOperation } = useAccess()
  const readOnly = !canOperation('saveOrderWorkflow')
  const ids = useMemo(() => internal.map(s => s.idStatus), [internal])
  const nameOf = useCallback((id: string) => internal.find(s => s.idStatus === id)?.name ?? id, [internal])

  const initial = useMemo(() => toDraft(workflow), [workflow])
  const [draft, setDraft] = useState<WorkflowDraft>(initial)
  const initialMode = useMemo(() => modeOf(initial, ids), [initial, ids])
  // The picker shows what the user chose: a custom flow that happens to be linear stays "A mi manera".
  const [mode, setMode] = useState<FlowMode>(initialMode.mode)
  const [allowBack, setAllowBack] = useState(initialMode.allowBack)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  useEffect(() => { setDraft(initial); setMode(initialMode.mode); setAllowBack(initialMode.allowBack) }, [initial, initialMode])
  useEffect(() => { setShowHelp(window.localStorage.getItem(HELP_KEY) !== 'seen') }, [])

  const dirty = !sameDraft(draft, initial)
  const issues = useMemo(() => flowIssues(draft, ids), [draft, ids])
  const stuck = useMemo(() => new Set(issues.filter(i => i.kind === 'stuck').map(i => i.stageId ?? '')), [issues])
  const changes = flowChanges(initial, draft)

  const chooseMode = (next: FlowMode) => {
    setMode(next)
    if (next === 'free') { setDraft({ ...draft, enabled: false }); return }
    if (next === 'ordered') { setDraft(orderedDraft(draft, ids, allowBack)); return }
    // Custom starts from what is configured; from scratch it starts from the stage order.
    setDraft(draft.enabled || draft.transitions.size > 0 ? { ...draft, enabled: true } : orderedDraft(draft, ids, false))
    setExpanded(ids[0] ?? null)
  }
  const editStage = (id: string) => { setMode('custom'); setDraft(d => ({ ...d, enabled: true })); setExpanded(id) }
  const connectTo = (id: string) => editStage(ids[Math.max(0, ids.indexOf(id) - 1)] ?? id)
  const markEnd = (id: string) => {
    setDraft(d => (d.locked.has(id) ? d : toggleLocked(d, id)))
    if (mode === 'ordered') { setMode('custom') }
  }
  const closeHelp = () => { window.localStorage.setItem(HELP_KEY, 'seen'); setShowHelp(false) }

  const discard = () => { setDraft(initial); setMode(initialMode.mode); setAllowBack(initialMode.allowBack); setExpanded(null) }
  const save = async () => {
    try {
      await actions.saveWorkflow(toInput(draft, ids))
      sendNotification({
        title: 'Recorrido guardado',
        description: draft.enabled ? 'El tablero ya solo permite los movimientos que elegiste.' : 'Los pedidos se mueven libremente entre tus etapas.',
        backgroundColor: 'success'
      })
    } catch (error) {
      if (error instanceof OrderWorkflowError && error.code === 'WORKFLOW_VERSION_CONFLICT') {
        sendNotification({ title: 'Alguien más cambió el recorrido', description: 'Cargamos la versión actual; revisa y vuelve a guardar.', backgroundColor: 'warning' })
        onReload()
        return
      }
      sendNotification({ title: 'No se guardó el recorrido', description: error instanceof Error ? error.message : 'Intenta nuevamente.', backgroundColor: 'error' })
    }
  }

  if (internal.length === 0) {
    return (
      <div className={styles.emptyFlow}>
        <strong>Primero crea las etapas de tus pedidos</strong>
        <p>Por ejemplo «En cocina», «Empacado» o «En camino». Después decides cómo pasan de una a otra.</p>
        <Button type="button" primary onClick={onEditStages}>Crear etapas</Button>
      </div>
    )
  }

  return (
    <div className={styles.flow}>
      <header className={styles.flowHead}>
        <div>
          <h3 className={styles.flowTitle}>¿Cómo se mueven tus pedidos entre etapas?</h3>
          <p className={styles.flowLead}>Solo organiza el trabajo. Cobrar, devolver o cancelar una venta no depende de esto.</p>
        </div>
        {!showHelp && <button type="button" className={styles.linkButton} onClick={() => setShowHelp(true)}><FlowIcon name="IconInfo" />¿Cómo funciona?</button>}
      </header>

      {showHelp && (
        <aside className={styles.help} aria-label="Cómo funciona">
          <FlowIcon name="IconInfo" size={18} />
          <ol>
            <li><strong>Elige cómo se mueven</strong> tus pedidos.</li>
            <li><strong>Revisa el recorrido</strong>: de dónde sale y dónde termina cada pedido.</li>
            <li><strong>Pruébalo</strong> con un pedido de ejemplo y guarda.</li>
          </ol>
          <button type="button" className={styles.linkButton} onClick={closeHelp}>Entendido</button>
        </aside>
      )}

      <FlowModePicker value={mode} onChange={chooseMode} disabled={readOnly} />

      <div className={styles.areas}>
        <section className={styles.area} aria-labelledby="flow-path-title">
          <header className={styles.areaHead}>
            <h4 id="flow-path-title" className={styles.areaTitle}>Recorrido</h4>
            <button type="button" className={styles.linkButton} onClick={onEditStages}>Editar u ordenar etapas</button>
          </header>
          {mode === 'ordered' && (
            <div className={styles.optionRow}>
              <ToggleSwitch
                checked={allowBack}
                size="small"
                disabled={readOnly}
                label="Permitir volver a la etapa anterior"
                onChange={value => { setAllowBack(value); setDraft(orderedDraft(draft, ids, value)) }}
              />
            </div>
          )}
          <FlowStages
            stages={internal}
            draft={draft}
            mode={mode}
            expanded={expanded}
            // Opening a stage in «Paso a paso» makes it an exception: the flow becomes «A mi manera», as configured.
            onExpand={id => { if (id && mode === 'ordered') { setMode('custom') } setExpanded(id) }}
            onToggleMove={(from, to) => setDraft(d => toggleTransition(d, from, to))}
            onToggleEnd={id => setDraft(d => toggleLocked(d, id))}
            stuck={stuck}
            readOnly={readOnly}
          />
          {draft.enabled && (
            <FlowIssues
              issues={issues}
              nameOf={nameOf}
              lastStageId={ids[ids.length - 1] ?? null}
              onMarkEnd={markEnd}
              onEditStage={editStage}
              onConnectTo={connectTo}
              onUseOrder={() => chooseMode('ordered')}
              readOnly={readOnly}
            />
          )}
        </section>

        <FlowSimulator stages={internal} draft={draft} />
      </div>

      <footer className={styles.flowFooter}>
        <p className={styles.changes} aria-live="polite" data-dirty={dirty && !readOnly}>
          {readOnly
            ? 'Solo lectura: tu rol no puede cambiar el recorrido.'
            : !dirty
              ? 'Sin cambios. Esto es lo que aplica hoy el tablero.'
              : describeChanges(changes, draft.enabled, nameOf)}
        </p>
        {!readOnly && (
          <div className={styles.footerActions}>
            <Button disabled={!dirty || actions.loading} onClick={discard} type="button">Descartar</Button>
            <Button disabled={!dirty || actions.loading} loading={actions.loading} onClick={() => { void save() }} primary type="button">Guardar recorrido</Button>
          </div>
        )}
      </footer>
    </div>
  )
}

/** One sentence with what the board will do differently after saving. */
function describeChanges (changes: ReturnType<typeof flowChanges>, enabled: boolean, nameOf: (id: string) => string): string {
  if (changes.modeChanged) {
    return enabled
      ? 'Al guardar, el tablero solo dejará mover los pedidos por el recorrido que ves.'
      : 'Al guardar, los pedidos podrán moverse a cualquier etapa.'
  }
  const parts: string[] = []
  if (changes.added) { parts.push(`${changes.added} ${changes.added === 1 ? 'movimiento nuevo' : 'movimientos nuevos'}`) }
  if (changes.removed) { parts.push(`${changes.removed} ${changes.removed === 1 ? 'movimiento quitado' : 'movimientos quitados'}`) }
  if (changes.newEnds.length) { parts.push(`termina en ${changes.newEnds.map(nameOf).join(', ')}`) }
  if (changes.oldEnds.length) { parts.push(`${changes.oldEnds.map(nameOf).join(', ')} deja de ser final`) }

  return `Cambios sin guardar: ${parts.join(' · ') || 'ajustes del recorrido'}. Los pedidos que ya están en el tablero no se mueven.`
}
