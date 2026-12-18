import { hasTransition, type WorkflowDraft } from './draft'

/**
 * Pure rules of the store workflow as the user configures it. They mirror the backend
 * (order_workflow/domain/workflow.ts → allowedTargets / assertWorkflowTransition):
 *  - workflow off: any stage can follow any stage;
 *  - on: only the listed moves; a final (locked) stage has no exit to another stage;
 *  - an order with no stage yet (a sale just registered, CONCLUIDA lane) can be placed in any stage.
 * Charging, refunding and cancelling are not moves of this workflow.
 */

const key = (from: string, to: string) => `${from}>${to}`

/** How the user thinks about the flow. Derived from the draft, never stored. */
export type FlowMode = 'free' | 'ordered' | 'custom'

/** Every stage goes to the next one in board order; optionally back to the previous one. The last one is final. */
export function orderedDraft (draft: WorkflowDraft, orderedIds: readonly string[], allowBack: boolean): WorkflowDraft {
  const transitions = new Set<string>()
  for (let i = 0; i < orderedIds.length - 1; i++) {
    transitions.add(key(orderedIds[i], orderedIds[i + 1]))
    if (allowBack) { transitions.add(key(orderedIds[i + 1], orderedIds[i])) }
  }
  // With "back" on, the last stage must keep its exit to the previous one: it cannot be final.
  const last = orderedIds[orderedIds.length - 1]
  const locked = new Set<string>(!allowBack && last ? [last] : [])

  return { ...draft, enabled: true, transitions, locked }
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every(v => b.has(v))

/** Which preset the draft matches, so the picker shows what is really configured. */
export function modeOf (draft: WorkflowDraft, orderedIds: readonly string[]): { mode: FlowMode; allowBack: boolean } {
  if (!draft.enabled) { return { mode: 'free', allowBack: false } }
  for (const allowBack of [false, true]) {
    const preset = orderedDraft(draft, orderedIds, allowBack)
    if (orderedIds.length > 1 && sameSet(preset.transitions, draft.transitions) && sameSet(preset.locked, draft.locked)) {
      return { mode: 'ordered', allowBack }
    }
  }

  return { mode: 'custom', allowBack: false }
}

/** Stages an order can go to from `from` (null = no stage yet). Same rule as the board and the backend. */
export function allowedFrom (draft: WorkflowDraft, from: string | null, orderedIds: readonly string[]): string[] {
  const others = orderedIds.filter(id => id !== from)
  if (from === null || !draft.enabled) { return others }
  if (draft.locked.has(from)) { return [] }

  return others.filter(to => hasTransition(draft, from, to))
}

/** Why a move is not allowed, in plain words (for the simulator). */
export function blockedReason (draft: WorkflowDraft, from: string, nameOf: (id: string) => string): string {
  return draft.locked.has(from)
    ? `${nameOf(from)} es donde termina el recorrido: el pedido ya no cambia de etapa.`
    : `No marcaste que desde ${nameOf(from)} se pueda pasar ahí.`
}

export type FlowIssueKind = 'empty' | 'stuck' | 'noEnd' | 'unreached'
export interface FlowIssue {
  kind: FlowIssueKind
  /** Stage concerned (null for whole-flow issues). */
  stageId: string | null
  /** 'problem': orders can get stuck. 'tip': valid, but probably not what the store wants. */
  severity: 'problem' | 'tip'
}

/**
 * Problems of the draft. None blocks saving (the backend accepts them): they explain consequences.
 *  - stuck: a stage with no exit that is not marked as the end → orders stop there by mistake;
 *  - noEnd: the flow is on and no stage is an end → there is no "done" for an order;
 *  - unreached: no stage leads to it → it is only used by placing an order there directly;
 *  - empty: no move at all → one cause, reported once instead of one issue per stage.
 */
export function flowIssues (draft: WorkflowDraft, orderedIds: readonly string[]): FlowIssue[] {
  if (!draft.enabled || orderedIds.length === 0) { return [] }
  if (orderedIds.length > 1 && orderedIds.every(id => allowedFrom(draft, id, orderedIds).length === 0) &&
    orderedIds.some(id => !draft.locked.has(id))) {
    return [{ kind: 'empty', stageId: null, severity: 'problem' }]
  }
  const issues: FlowIssue[] = []
  for (const id of orderedIds) {
    if (!draft.locked.has(id) && allowedFrom(draft, id, orderedIds).length === 0) { issues.push({ kind: 'stuck', stageId: id, severity: 'problem' }) }
  }
  if (orderedIds.every(id => !draft.locked.has(id))) { issues.push({ kind: 'noEnd', stageId: null, severity: 'tip' }) }
  const first = orderedIds[0]
  for (const id of orderedIds) {
    if (id === first) { continue }
    if (!orderedIds.some(from => from !== id && allowedFrom(draft, from, orderedIds).includes(id))) {
      issues.push({ kind: 'unreached', stageId: id, severity: 'tip' })
    }
  }

  return issues
}

export interface FlowChanges {
  modeChanged: boolean
  added: number
  removed: number
  /** Stages that became / stopped being an end. */
  newEnds: string[]
  oldEnds: string[]
}

/** What saving would change, compared with the stored workflow. */
export function flowChanges (initial: WorkflowDraft, draft: WorkflowDraft): FlowChanges {
  const active = (d: WorkflowDraft) => (d.enabled ? d.transitions : new Set<string>())
  const before = active(initial)
  const after = active(draft)

  return {
    modeChanged: initial.enabled !== draft.enabled,
    added: [...after].filter(k => !before.has(k)).length,
    removed: [...before].filter(k => !after.has(k)).length,
    newEnds: [...draft.locked].filter(id => draft.enabled && !initial.locked.has(id)),
    oldEnds: [...initial.locked].filter(id => !draft.locked.has(id))
  }
}

/** Splits destinations into "forward" and "back" by board order, so the editor speaks in steps. */
export function splitByDirection (from: string, targets: readonly string[], orderedIds: readonly string[]) {
  const rank = new Map(orderedIds.map((id, index) => [id, index]))
  const at = rank.get(from) ?? 0

  return {
    forward: targets.filter(id => (rank.get(id) ?? 0) > at),
    back: targets.filter(id => (rank.get(id) ?? 0) < at)
  }
}
