/** GraphQL error code of a mutation rejected because the store has no plan. */
export const LICENSE_REQUIRED = 'LICENSE_REQUIRED'

const EVENT = 'app.license.required'
/** One notice for a burst of rejected mutations. */
const BURST_MS = 3_000
let announcedAt = 0

export const announceLicenseRequired = (message?: string): void => {
  if (typeof window === 'undefined' || !message || Date.now() - announcedAt < BURST_MS) {return}
  announcedAt = Date.now()
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }))
}

/** Returns the unsubscribe function. */
export const onLicenseRequired = (listener: (message: string) => void): (() => void) => {
  const handle = (event: Event): void => { listener((event as CustomEvent<string>).detail) }
  window.addEventListener(EVENT, handle)
  return () => { window.removeEventListener(EVENT, handle) }
}
