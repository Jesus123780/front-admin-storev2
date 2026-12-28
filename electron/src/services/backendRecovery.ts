import { type BackendStartError, DB_LOCKED_CODE, type DbLockOwner } from './startBackend'

export interface BackendRecoveryDeps {
  /** Why the backend is down; undefined while it runs. */
  failure: () => BackendStartError | undefined
  /** The app is quitting: nothing is shown nor started. */
  stopping: () => boolean
  /** Database held by another server. Resolves with true to start again. */
  resolveLock: (owner: DbLockOwner) => Promise<boolean>
  /** Any other failure. Resolves with true to start again. */
  reportFailure: (detail: string) => Promise<boolean>
  retry: () => Promise<unknown>
}

/**
 * Tells the user that the backend is down and starts it again when asked, both after a failed
 * start and after a crash it did not recover from. Only one conversation at a time: a second
 * call while a dialog is open or a retry is running does nothing (the loop re-reads the failure).
 */
export const createBackendRecovery = (deps: BackendRecoveryDeps): () => Promise<void> => {
  let running = false
  return async () => {
    if (running) {return}
    running = true
    try {
      for (;;) {
        const failure = deps.failure()
        if (deps.stopping() || !failure) {return}
        const retry = failure.code === DB_LOCKED_CODE && failure.lockOwner
          ? await deps.resolveLock(failure.lockOwner)
          : await deps.reportFailure(failure.message)
        if (!retry || deps.stopping()) {return}
        await deps.retry()
      }
    } finally {
      running = false
    }
  }
}
