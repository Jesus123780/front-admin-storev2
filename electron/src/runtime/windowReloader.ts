/**
 * Reloads a window when the runtime config changed, without aborting a page
 * that is still loading.
 *
 * `webContents.loadURL()` rejects with ERR_ABORTED (-3) when another
 * main-frame navigation starts before the first one finishes. A reload in
 * that window used to make `createWindow()` fail and quit the app. Here a
 * change that arrives while the document is loading is remembered and applied
 * once the load settles (one reload, however many changes arrived).
 */

/** Minimal slice of Electron's WebContents used here (testable without Electron). */
export interface ReloadableContents {
  isDestroyed: () => boolean
  isLoading: () => boolean
  reload: () => void
  on(event: 'did-stop-loading', listener: () => void): unknown
  on(event: 'destroyed', listener: () => void): unknown
}

export interface WindowReloader {
  /** Requests a reload; deferred while loading, skipped when destroyed or disabled. */
  request: () => void
  /** Whether a deferred reload is waiting for the current load to settle. */
  pending: () => boolean
}

export const createWindowReloader = (
  contents: ReloadableContents,
  /** False during shutdown: never reload a page that is about to close. */
  enabled: () => boolean = () => true
): WindowReloader => {
  let pending = false

  const reloadNow = (): void => {
    pending = false
    if (contents.isDestroyed() || !enabled()) {return}
    contents.reload()
  }

  // 'did-stop-loading' fires after the document settles, whether it loaded or
  // failed, so a pending update is never lost.
  contents.on('did-stop-loading', () => {
    if (pending) {reloadNow()}
  })
  contents.on('destroyed', () => { pending = false })

  return {
    request: () => {
      if (contents.isDestroyed() || !enabled()) {return}
      if (contents.isLoading()) {
        pending = true
        return
      }
      reloadNow()
    },
    pending: () => pending
  }
}

/** ERR_ABORTED: the navigation was replaced by another one (not a load failure). */
export const isAbortedNavigation = (error: unknown): boolean => {
  const { code, errno } = (error ?? {}) as { code?: unknown, errno?: unknown }
  return code === 'ERR_ABORTED' || errno === -3
}
