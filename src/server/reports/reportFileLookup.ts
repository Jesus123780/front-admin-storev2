import { backendBaseUrl } from '../../utils/network/backendUrl'

const LOOKUP_TIMEOUT_MS = 10_000
const DEVICE_COOKIE = 'pos_device'
/** Set by the desktop LAN gateway, which drops any sent by the client; the backend verifies the key. */
const LAN_HEADERS = ['x-pos-lan-key', 'x-pos-lan-ip'] as const

const QUERY = `query ReportFile($fileName: String!) {
  reportFile(fileName: $fileName) { success fileName }
}`

export type ReportFileAccess = 'allowed' | 'denied' | 'unavailable'

/** Who is really asking: without this the backend only sees this computer and skips device pairing. */
export const deviceHeadersOf = (request: Request, deviceCookie: string | undefined): Record<string, string> => {
  const headers: Record<string, string> = {}
  for (const name of LAN_HEADERS) {
    const value = request.headers.get(name)
    if (value) {headers[name] = value}
  }
  if (deviceCookie && /^[\w.~-]+$/.test(deviceCookie)) {headers.cookie = `${DEVICE_COOKIE}=${deviceCookie}`}
  return headers
}

interface ReportFileLookup {
  /** Access token of the session (the `session` cookie). */
  token: string
  /** Active store (the `restaurant` cookie). */
  restaurant: string
  fileName: string
  /** Origin of the request, from `deviceHeadersOf`. */
  deviceHeaders?: Record<string, string>
}

/**
 * Asks the backend whether this session may download the file: it must belong to a finished
 * report of the same person and store, and still be covered by their permissions.
 *
 * @returns 'unavailable' when the backend could not answer; the file is not served either.
 */
export const lookupReportFile = async ({ token, restaurant, fileName, deviceHeaders }: ReportFileLookup): Promise<ReportFileAccess> => {
  if (!token || !restaurant) {return 'denied'}
  const baseUrl = backendBaseUrl()
  if (!baseUrl) {return 'unavailable'}
  try {
    const response = await fetch(`${baseUrl}/graphql`, {
      method: 'POST',
      headers: { ...deviceHeaders, 'content-type': 'application/json', authorization: `Bearer ${token}`, restaurant },
      body: JSON.stringify({ query: QUERY, variables: { fileName } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
    })
    if (response.status >= 500) {return 'unavailable'}
    const payload = await response.json() as { data?: { reportFile?: { success?: boolean, fileName?: string | null } | null } | null }
    const file = payload.data?.reportFile
    return file?.success === true && file.fileName === fileName ? 'allowed' : 'denied'
  } catch {
    return 'unavailable'
  }
}
