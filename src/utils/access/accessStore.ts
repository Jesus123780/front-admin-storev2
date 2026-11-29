import {
  evaluateOperation,
  type MyAccess,
  type OperationDecision,
  type OperationPolicyView
} from 'npm-pkg-hook'

/**
 * Module-level snapshot of the effective access in the active store.
 *
 * The Apollo link lives outside React, so it reads this snapshot to avoid
 * sending operations the role cannot perform. Until it is `ready`, nothing
 * is blocked (the backend still enforces every request).
 */
interface AccessSnapshot {
  ready: boolean
  idStore: string | null
  access: Pick<MyAccess, 'isOwner' | 'permissions'> | null
  policies: Map<string, OperationPolicyView>
}

let snapshot: AccessSnapshot = { ready: false, idStore: null, access: null, policies: new Map() }

export const setAccessSnapshot = (next: AccessSnapshot): void => {
  snapshot = next
}

export const resetAccessSnapshot = (): void => {
  snapshot = { ready: false, idStore: null, access: null, policies: new Map() }
}

export const getAccessSnapshot = (): AccessSnapshot => snapshot

export const decideOperation = (type: 'QUERY' | 'MUTATION', name: string): OperationDecision => {
  if (!snapshot.ready) {return 'unknown'}
  return evaluateOperation(snapshot.policies.get(`${type}:${name}`), snapshot.access)
}
