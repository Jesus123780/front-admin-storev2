/**
 * Policy for `window.open` / `target=_blank` coming from any renderer.
 * The desktop app is a single window. The only exception is the customer display, which goes on a second screen.
 * - Same origin as the app (internal routes): the window that asked navigates to it.
 * - Same origin, raw files (`/api/…`: images, downloads): system viewer, so the app window is not left on a
 *   page without navigation.
 * - Other http(s) pages: never inside the app (a child window inherits the preload bridge and hides
 *   the address bar); they go to the system browser, which has no access to the bridge.
 * - Any other scheme (javascript:, file:, data:, about:, custom protocols) or URLs with credentials:
 *   denied without opening anything.
 */
export type WindowOpenDecision =
  | { action: 'navigate', url: string }
  | { action: 'external', url: string }
  | { action: 'display' }
  | { action: 'deny' }

/** Page for the customer's screen: no session, no controls. */
export const CUSTOMER_DISPLAY_PATH = '/customer-display'

/** Origins the app is served from (frontend, LAN, dev server); invalid or empty values are skipped. */
export const appOrigins = (urls: ReadonlyArray<string | null | undefined>): Set<string> => {
  const origins = new Set<string>()
  for (const value of urls) {
    if (!value) {continue}
    try {
      origins.add(new URL(value).origin)
    } catch {
      // Not a URL: never trusted.
    }
  }
  return origins
}

export const windowOpenDecision = (rawUrl: string, origins: ReadonlySet<string>): WindowOpenDecision => {
  let target: URL
  try {
    target = new URL(rawUrl)
  } catch {
    return { action: 'deny' }
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {return { action: 'deny' }}
  if (target.username || target.password) {return { action: 'deny' }}
  if (origins.has(target.origin) && target.pathname === CUSTOMER_DISPLAY_PATH) {return { action: 'display' }}
  if (origins.has(target.origin) && !target.pathname.startsWith('/api/')) {return { action: 'navigate', url: target.toString() }}
  return { action: 'external', url: target.toString() }
}
