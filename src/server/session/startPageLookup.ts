import { backendBaseUrl } from '../../utils/network/backendUrl'
import { startPageFromValue } from '../../utils/startPage'

/** Longer than this and the landing would feel stuck: the dashboard opens and the client decides. */
const LOOKUP_TIMEOUT_MS = 1500

const QUERY = `query StartPage($scope: ConfigurationScope!, $componentName: String!, $key: String!) {
  getConfiguration(scope: $scope, componentName: $componentName, key: $key) { value }
}`

/** Same component/key the profile screen saves (container/configuration/profile/schema). */
const VARIABLES = { scope: 'USER', componentName: 'UserPreferences', key: 'startPage' }

export interface StartPageLookup {
  /** Access token of the session (the `session` cookie). */
  token: string
  /** Active store (the `restaurant` cookie). */
  restaurant: string
  fetchImpl?: typeof fetch
  baseUrl?: string
}

/**
 * Reads the personal start page of the signed-in user from the backend (database), on the
 * server. Edge-safe: only `fetch`.
 *
 * @returns the saved page (a known internal route), `undefined` when the user saved none
 * (default), or `null` when it could not be read (backend down, expired token, device not
 * allowed…): the caller must not treat that as "no preference".
 */
export const lookupStartPage = async ({
  token,
  restaurant,
  fetchImpl = fetch,
  baseUrl = backendBaseUrl()
}: StartPageLookup): Promise<string | undefined | null> => {
  if (!token || !restaurant || !baseUrl) {return null}
  try {
    const response = await fetchImpl(`${baseUrl}/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        restaurant
      },
      body: JSON.stringify({ query: QUERY, variables: VARIABLES }),
      cache: 'no-store',
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
    })
    if (!response.ok) {return null}
    const payload = await response.json() as {
      data?: { getConfiguration?: { value?: unknown } | null } | null
      errors?: unknown[]
    }
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {return null}
    if (!payload.data) {return null}
    const stored = payload.data.getConfiguration
    if (stored === null || stored === undefined) {return undefined}
    // A stored value that is not a known route is ignored like a missing one (never an open redirect).
    return startPageFromValue(stored.value) ?? undefined
  } catch {
    return null
  }
}
