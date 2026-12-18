'use client'

import type { OrderWorkflowStatus } from 'npm-pkg-hook'
import { ToggleSwitch } from 'pkg-components'
import React from 'react'

import { hasTransition, type WorkflowDraft } from '../draft'
import {
 allowedFrom, type FlowMode, splitByDirection 
} from '../flow-rules'
import styles from './flow.module.css'
import { FlowIcon } from './FlowIcon'

interface Props {
  stages: OrderWorkflowStatus[]
  draft: WorkflowDraft
  mode: FlowMode
  /** Stage whose moves are being edited (custom mode). */
  expanded: string | null
  onExpand: (id: string | null) => void
  onToggleMove: (from: string, to: string) => void
  onToggleEnd: (id: string) => void
  /** Stages with orders that would get stuck (shown on the path). */
  stuck: ReadonlySet<string>
  readOnly?: boolean
}

const colorOf = (s: Pick<OrderWorkflowStatus, 'backgroundColor' | 'color'>) => s.backgroundColor ?? s.color ?? 'var(--color-neutral-gray-silver, #c4c4c4)'
const listNames = (ids: readonly string[], nameOf: (id: string) => string) => ids.map(nameOf).join(', ')

/**
 * The path of an order, read top to bottom: where it starts, each stage with where it can go,
 * and where it ends. In "A mi manera" a stage opens to answer one question at a time.
 */
export function FlowStages ({ stages, draft, mode, expanded, onExpand, onToggleMove, onToggleEnd, stuck, readOnly = false }: Props) {
  const ids = stages.map(s => s.idStatus)
  const nameOf = (id: string) => stages.find(s => s.idStatus === id)?.name ?? id

  return (
    <ol className={styles.path} aria-label="Recorrido de un pedido">
      <li className={styles.pathEdge}>
        <span className={styles.edgeDot} aria-hidden="true" />
        <span><strong>Llega un pedido</strong> · lo colocas en cualquier etapa para empezar</span>
      </li>

      {stages.map((stage, index) => {
        const id = stage.idStatus
        const isEnd = draft.enabled && draft.locked.has(id)
        const targets = allowedFrom(draft, id, ids)
        const { forward, back } = splitByDirection(id, targets, ids)
        const open = mode === 'custom' && expanded === id
        const summary = !draft.enabled
          ? 'Puede pasar a cualquier etapa'
          : isEnd
            ? 'Aquí termina el recorrido'
            : targets.length === 0
              ? 'Sin salida: el pedido se queda aquí'
              : [forward.length ? `Avanza a ${listNames(forward, nameOf)}` : '', back.length ? `vuelve a ${listNames(back, nameOf)}` : ''].filter(Boolean).join(' · ')

        return (
          <li key={id} className={styles.stage} data-end={isEnd} data-stuck={stuck.has(id)} data-open={open}>
            <span className={styles.stageNumber} style={{ '--stage-color': colorOf(stage) } as React.CSSProperties} aria-hidden="true">
              {isEnd ? <FlowIcon name="IconLock" size={12} /> : index + 1}
            </span>
            <div className={`${styles.stageBody} ${styles.traceable}`} data-active={open}>
              {mode !== 'free' && !readOnly
                ? (
                  <button
                    type="button"
                    className={styles.stageHead}
                    aria-expanded={open}
                    aria-controls={`flow-stage-${id}`}
                    onClick={() => onExpand(open ? null : id)}
                  >
                    <span className={styles.stageName}>{stage.name}</span>
                    <span className={styles.stageSummary}>{summary}</span>
                    <span className={styles.stageAction}>
                      <FlowIcon name={open ? 'IconMiniCheck' : 'IconEdit'} />
                      {open ? 'Listo' : 'Cambiar'}
                    </span>
                  </button>
                  )
                : (
                  <div className={styles.stageHead}>
                    <span className={styles.stageName}>{stage.name}</span>
                    <span className={styles.stageSummary}>{summary}</span>
                  </div>
                  )}

              {open && (
                <div id={`flow-stage-${id}`} className={styles.stageEditor} role="group" aria-label={`Movimientos desde ${stage.name}`}>
                  <p className={styles.question}>Cuando un pedido está en <strong>{stage.name}</strong>, ¿a dónde puede pasar?</p>
                  {!isEnd && (
                    <>
                      <MoveGroup label="Avanzar a" from={id} options={ids.slice(index + 1)} draft={draft} nameOf={nameOf} onToggle={onToggleMove} />
                      <MoveGroup label="Volver a" from={id} options={ids.slice(0, index)} draft={draft} nameOf={nameOf} onToggle={onToggleMove} />
                    </>
                  )}
                  <div className={styles.endToggle}>
                    <ToggleSwitch
                      checked={isEnd}
                      size="small"
                      label={isEnd ? 'Aquí termina el recorrido: el pedido ya no cambia de etapa' : 'Aquí termina el recorrido'}
                      onChange={() => onToggleEnd(id)}
                    />
                  </div>
                </div>
              )}
            </div>
          </li>
        )
      })}

      <li className={styles.pathEdge} data-kind="end">
        <span className={styles.edgeDot} aria-hidden="true" />
        <span>
          {!draft.enabled
            ? 'Sin final fijo: tú decides cuándo está listo'
            : ids.some(id => draft.locked.has(id))
              ? <>Termina en <strong>{listNames(ids.filter(id => draft.locked.has(id)), nameOf)}</strong></>
              : 'Aún no marcaste dónde termina'}
        </span>
      </li>
    </ol>
  )
}

function MoveGroup ({ label, from, options, draft, nameOf, onToggle }: {
  label: string
  from: string
  options: readonly string[]
  draft: WorkflowDraft
  nameOf: (id: string) => string
  onToggle: (from: string, to: string) => void
}) {
  if (options.length === 0) { return null }

  return (
    <div className={styles.moveGroup}>
      <span className={styles.moveLabel}>{label}</span>
      <div className={styles.moveOptions}>
        {options.map(to => {
          const on = hasTransition(draft, from, to)
          return (
            <button key={to} type="button" className={styles.moveOption} aria-pressed={on} onClick={() => onToggle(from, to)}>
              <FlowIcon name={on ? 'IconMiniCheck' : 'IconPlus'} size={12} />{nameOf(to)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
