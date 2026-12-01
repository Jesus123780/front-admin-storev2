import type { OrderWorkflow, SaveOrderWorkflowInput } from 'npm-pkg-hook'

/** Editable copy of the store workflow. Only INTERNAL statuses take part. */
export interface WorkflowDraft {
  enabled: boolean
  /** `${from}>${to}` keys. */
  transitions: Set<string>
  locked: Set<string>
  version: number
}

const key = (from: string, to: string) => `${from}>${to}`

export function toDraft (workflow: OrderWorkflow): WorkflowDraft {
  return {
    enabled: workflow.enabled,
    transitions: new Set(workflow.transitions.map(t => key(t.fromStatusId, t.toStatusId))),
    locked: new Set(workflow.statuses.filter(s => s.locked).map(s => s.idStatus)),
    version: workflow.version
  }
}

export const hasTransition = (draft: WorkflowDraft, from: string, to: string) => draft.transitions.has(key(from, to))

export function toggleTransition (draft: WorkflowDraft, from: string, to: string): WorkflowDraft {
  if (from === to || draft.locked.has(from)) {return draft}
  const transitions = new Set(draft.transitions)
  if (transitions.has(key(from, to))) {transitions.delete(key(from, to))}
  else {transitions.add(key(from, to))}

  return { ...draft, transitions }
}

/** A final (locked) status has no exits: locking it drops its outgoing transitions. */
export function toggleLocked (draft: WorkflowDraft, idStatus: string): WorkflowDraft {
  const locked = new Set(draft.locked)
  let transitions = draft.transitions
  if (locked.has(idStatus)) {locked.delete(idStatus)}
  else {
    locked.add(idStatus)
    transitions = new Set([...draft.transitions].filter(k => !k.startsWith(`${idStatus}>`)))
  }

  return { ...draft, locked, transitions }
}

/** Builds the save input; ids not among `internalIds` (removed or financial) are dropped. */
export function toInput (draft: WorkflowDraft, internalIds: readonly string[]): SaveOrderWorkflowInput {
  const known = new Set(internalIds)
  const transitions = [...draft.transitions]
    .map(k => k.split('>'))
    .filter(([from, to]) => known.has(from) && known.has(to) && !draft.locked.has(from))
    .map(([fromStatusId, toStatusId]) => ({ fromStatusId, toStatusId }))

  return {
    enabled: draft.enabled,
    transitions,
    lockedStatusIds: [...draft.locked].filter(id => known.has(id)),
    expectedVersion: draft.version
  }
}

export function sameDraft (a: WorkflowDraft, b: WorkflowDraft): boolean {
  const same = (x: Set<string>, y: Set<string>) => x.size === y.size && [...x].every(v => y.has(v))

  return a.enabled === b.enabled && same(a.transitions, b.transitions) && same(a.locked, b.locked)
}


/** "Usar el orden del tablero": each status goes to the next one; the last one is where the work ends. */
export function linearDraft (draft: WorkflowDraft, orderedIds: readonly string[]): WorkflowDraft {
  const transitions = new Set<string>()
  for (let i = 0; i < orderedIds.length - 1; i++) { transitions.add(key(orderedIds[i], orderedIds[i + 1])) }
  const last = orderedIds[orderedIds.length - 1]

  return { ...draft, enabled: true, transitions, locked: new Set(last ? [last] : []) }
}

/** Statuses whose orders get stuck: no exit and not final. Any step can be entered by moving the sale from CONCLUIDA. */
export function flowProblems (draft: WorkflowDraft, orderedIds: readonly string[]) {
  const stuck = new Set<string>()
  if (!draft.enabled) { return { stuck } }
  for (const id of orderedIds) {
    if (!draft.locked.has(id) && !orderedIds.some(to => hasTransition(draft, id, to))) { stuck.add(id) }
  }

  return { stuck }
}
