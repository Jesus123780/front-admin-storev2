'use client'

import React from 'react'

import type { FlowIssue } from '../flow-rules'
import styles from './flow.module.css'
import { FlowIcon } from './FlowIcon'

interface Props {
  issues: FlowIssue[]
  nameOf: (id: string) => string
  /** Last stage in board order (suggested end). */
  lastStageId: string | null
  onMarkEnd: (id: string) => void
  onEditStage: (id: string) => void
  /** Opens the stage before `id`, where a move to it can be added. */
  onConnectTo: (id: string) => void
  /** Fills the flow from the stage order («Paso a paso»). */
  onUseOrder: () => void
  readOnly?: boolean
}

const joinNames = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`

/**
 * Each issue says what happens, the consequence and offers the fix as a button.
 * Problems (orders get stuck) come first; tips never block saving.
 */
export function FlowIssues ({ issues, nameOf, lastStageId, onMarkEnd, onEditStage, onConnectTo, onUseOrder, readOnly = false }: Props) {
  if (issues.length === 0) {
    return <p className={styles.allGood} role="status"><FlowIcon name="IconSuccess" />Todo en orden: ningún pedido se queda atascado.</p>
  }
  // One row per kind (not per stage): the same cause is explained once, with its stages listed.
  const byKind = (kind: FlowIssue['kind']) => issues.filter(i => i.kind === kind).map(i => i.stageId).filter((id): id is string => id !== null)
  const stuck = byKind('stuck')
  const unreached = byKind('unreached')
  const rows: Array<{ key: string; severity: FlowIssue['severity']; text: React.ReactNode; actions: React.ReactNode }> = []

  if (issues.some(i => i.kind === 'empty')) {
    rows.push({
      key: 'empty',
      severity: 'problem',
      text: <>Todavía no hay ningún movimiento: los pedidos no pueden cambiar de etapa.</>,
      actions: <button type="button" className={styles.issueAction} onClick={onUseOrder}>Usar el orden de mis etapas</button>
    })
  }
  if (stuck.length > 0) {
    const names = stuck.map(nameOf)
    rows.push({
      key: 'stuck',
      severity: 'problem',
      text: <>Los pedidos que lleguen a <strong>{joinNames(names)}</strong> se quedan ahí sin poder avanzar.</>,
      actions: (
        <>
          <button type="button" className={styles.issueAction} onClick={() => onEditStage(stuck[0])}>Elegir a dónde pasa {stuck.length > 1 ? names[0] : ''}</button>
          {stuck.length === 1 && <button type="button" className={styles.issueAction} onClick={() => onMarkEnd(stuck[0])}>Es el final</button>}
        </>
      )
    })
  }
  if (issues.some(i => i.kind === 'noEnd') && lastStageId) {
    rows.push({
      key: 'noEnd',
      severity: 'tip',
      text: <>Ninguna etapa marca el final: nunca sabrás cuándo un pedido está terminado.</>,
      actions: <button type="button" className={styles.issueAction} onClick={() => onMarkEnd(lastStageId)}>Terminar en {nameOf(lastStageId)}</button>
    })
  }
  if (unreached.length > 0) {
    const names = unreached.map(nameOf)
    rows.push({
      key: 'unreached',
      severity: 'tip',
      text: <>Ninguna etapa lleva a <strong>{joinNames(names)}</strong>: solo se usa{unreached.length > 1 ? 'n' : ''} si colocas el pedido ahí directamente.</>,
      actions: <button type="button" className={styles.issueAction} onClick={() => onConnectTo(unreached[0])}>Conectar {names[0]}</button>
    })
  }

  return (
    <ul className={styles.issues} aria-label="Revisa tu recorrido">
      {rows.map(row => (
        <li key={row.key} className={styles.issue} data-severity={row.severity}>
          <FlowIcon name={row.severity === 'problem' ? 'IconWarning' : 'IconInfo'} size={16} />
          <span className={styles.issueText}>{row.text}</span>
          {!readOnly && <span className={styles.issueActions}>{row.actions}</span>}
        </li>
      ))}
    </ul>
  )
}
