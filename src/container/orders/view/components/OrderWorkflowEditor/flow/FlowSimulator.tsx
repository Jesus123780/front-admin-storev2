'use client'

import type { OrderWorkflowStatus } from 'npm-pkg-hook'
import React, { useEffect, useState } from 'react'

import type { WorkflowDraft } from '../draft'
import { allowedFrom, blockedReason } from '../flow-rules'
import styles from './flow.module.css'
import { FlowIcon } from './FlowIcon'

interface Props {
  stages: OrderWorkflowStatus[]
  draft: WorkflowDraft
}

/**
 * Try the flow with a sample order. Local state only: it never calls the server, so it cannot
 * create sales, move stock or money. Same rule as the board (allowedFrom mirrors the backend).
 */
export function FlowSimulator ({ stages, draft }: Props) {
  const ids = stages.map(s => s.idStatus)
  const nameOf = (id: string) => stages.find(s => s.idStatus === id)?.name ?? id
  const [trail, setTrail] = useState<string[]>([])
  const current = trail[trail.length - 1] ?? null
  // A stage removed elsewhere ends the test instead of leaving it in an unknown place.
  useEffect(() => { if (current && !ids.includes(current)) { setTrail([]) } }, [current, ids])

  const allowed = allowedFrom(draft, current, ids)
  const blocked = current === null ? [] : ids.filter(id => id !== current && !allowed.includes(id))
  const isEnd = current !== null && draft.enabled && draft.locked.has(current)
  const currentStage = stages.find(s => s.idStatus === current)

  return (
    <section className={styles.simulator} aria-labelledby="flow-sim-title">
      <header className={styles.simHead}>
        <h4 id="flow-sim-title" className={styles.areaTitle}>Pruébalo</h4>
        <button type="button" className={styles.linkButton} onClick={() => setTrail([])} disabled={trail.length === 0}>
          <FlowIcon name="IconReload" />Reiniciar
        </button>
      </header>
      <p className={styles.simNote}>Pedido de prueba: no crea ventas ni mueve dinero o inventario.</p>

      <div className={styles.simCard} aria-live="polite">
        <div className={styles.simCardTop}>
          <strong>#PRUEBA</strong>
          {/* key: the chip re-enters on each move, so the change is noticed. */}
          <span key={current ?? 'none'} className={styles.simStage} data-empty={current === null} style={{ '--stage-color': currentStage?.backgroundColor ?? currentStage?.color ?? 'var(--color-neutral-gray-silver, #c4c4c4)' } as React.CSSProperties}>
            {current ? nameOf(current) : 'Sin etapa'}
          </span>
        </div>
        {trail.length > 0 && (
          <p className={styles.simTrail}>
            <span className={styles.srOnly}>Recorrido: </span>
            {['Llegó', ...trail.map(nameOf)].map((step, i) => (
              <React.Fragment key={`${step}-${i}`}>
                {i > 0 && <span className={styles.trailArrow} aria-hidden="true">→</span>}
                <span data-current={i === trail.length}>{step}</span>
              </React.Fragment>
            ))}
          </p>
        )}
      </div>

      {isEnd
        ? <p className={styles.simDone} role="status"><FlowIcon name="IconSuccess" />Recorrido terminado: en {nameOf(current)} el pedido ya no cambia de etapa.</p>
        : allowed.length === 0 && current !== null
          ? <p className={styles.simStuck} role="status"><FlowIcon name="IconWarning" />El pedido se quedó en {nameOf(current)} sin poder avanzar. Elige a dónde puede pasar o marca esta etapa como final.</p>
          : (
            <div className={styles.simMoves} role="group" aria-label={current ? `Desde ${nameOf(current)} puede pasar a` : 'Colocar el pedido en'}>
              <span className={styles.moveLabel}>{current ? 'Puede pasar a' : 'Colócalo en una etapa'}</span>
              <div className={styles.moveOptions}>
                {allowed.map(to => (
                  <button key={to} type="button" className={styles.simMove} onClick={() => setTrail([...trail, to])}>
                    {nameOf(to)}<FlowIcon name="IconArrowRight" size={12} />
                  </button>
                ))}
              </div>
            </div>
            )}

      {blocked.length > 0 && !isEnd && (
        <p className={styles.simBlocked}>
          <span className={styles.moveLabel}>No puede pasar a</span> {blocked.map(nameOf).join(', ')}. {current ? blockedReason(draft, current, nameOf) : ''}
        </p>
      )}
    </section>
  )
}
