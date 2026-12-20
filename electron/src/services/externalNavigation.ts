/**
 * Policy for `window.open` / `target=_blank` coming from any renderer.
 * - Same origin as the app (internal routes): allowed, as before, in an app window.
 * - Other http(s) pages: never inside the app (a child window inherits the preload bridge and hides
 *   the address bar); they go to the system browser, which has no access to the bridge.
 * - Any other scheme (javascript:, file:, data:, about:, custom protocols) or URLs with credentials:
 *   denied without opening anything.
 */
export type WindowOpenDecision =
  | { action: 'allow' }
  | { action: 'external', url: string }
  | { action: 'deny' }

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
  if (origins.has(target.origin)) {return { action: 'allow' }}
  return { action: 'external', url: target.toString() }
}
