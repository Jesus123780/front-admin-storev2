const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * When the app is opened from another device on the LAN (e.g. an invitation
 * link at http://192.168.x.x:3000) a backend URL pointing to `localhost`
 * would target that device. Swap the host for the one serving the page.
 */
export const resolveBackendUrl = (raw?: string | null): string => {
  const value = (raw ?? '').trim().replace(/\/+$/, '')
  if (!value || typeof window === 'undefined') {return value}

  try {
    const url = new URL(value)
    const pageHost = window.location.hostname

    if (LOCAL_HOSTS.has(url.hostname) && !LOCAL_HOSTS.has(pageHost)) {
      url.hostname = pageHost
      return url.toString().replace(/\/+$/, '')
    }
  } catch {
    return value
  }

  return value
}
