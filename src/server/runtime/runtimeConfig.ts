/**
 * Runtime (not build-time) endpoints for the browser.
 *
 * NEXT_PUBLIC_* values are inlined when Next.js builds, so they cannot follow
 * ports assigned by the OS at launch. The desktop shell exports the effective
 * endpoints into this process (POS_BACKEND_URL) and the page reads them
 * through /api/runtime/config.js before hydrating.
 *
 * Only public, non-secret data may be added here.
 */
export interface PosRuntimeConfig {
  /** Backend base URL (no trailing slash) or null when the build-time value applies. */
  backendUrl: string | null
  /**
   * Desktop only: whether other LAN devices can reach this machine
   * (POS_LAN_ENABLED exported by the orchestrator). null = not managed by the
   * desktop app (web/dev): keep the previous behaviour.
   *
   * A boolean also means "desktop-managed": consumers then never fall back to
   * the build-time backend URL. It is only published when the orchestrator
   * marked the process (POS_RUNTIME_MANAGED=1), so a POS_LAN_ENABLED set in a
   * developer .env cannot leave dev without a backend.
   */
  lanEnabled: boolean | null
  lanClient?: boolean
  /**
   * false when the same host is also served over plain http (development HTTPS gateway):
   * session cookies must then stay writable from both schemes. See cookieSecurity.
   */
  cookieSecure?: boolean
  /**
   * Published by the https side of the desktop LAN gateway: the http address of this same
   * app. Links meant for other devices (QR codes, pairing) keep using it, so they never
   * depend on a self-signed certificate.
   */
  plainOrigin?: string
}

const parseFlag = (raw: string | undefined): boolean | null =>
  raw === '1' ? true : raw === '0' ? false : null

const normalizeHttpUrl = (raw: string | undefined): string | null => {
  if (!raw) {return null}
  try {
    const url = new URL(raw.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {return null}
    return url.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

export const readRuntimeConfig = (env: NodeJS.ProcessEnv = process.env): PosRuntimeConfig => ({
  backendUrl: normalizeHttpUrl(env.POS_BACKEND_URL),
  lanEnabled: env.POS_RUNTIME_MANAGED === '1' ? (parseFlag(env.POS_LAN_ENABLED) ?? false) : null
})

/** JSON safe to embed in a <script> (no `</script>` / HTML injection). */
export const runtimeConfigScript = (config: PosRuntimeConfig): string => {
  const json = JSON.stringify(config)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  // The desktop preload may already have defined it (read-only): keep that one.
  return `if(!window.__POS_RUNTIME__){window.__POS_RUNTIME__=Object.freeze(${json});}`
}
