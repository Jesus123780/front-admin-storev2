import { isLoggedVar } from '../../../apollo/helpers/is-logged-var'

/** sessionStorage key read by Auth to show why the session ended. */
export const ACCESS_REVOKED_FLAG = 'app.access.revoked'

/**
 * Ends the session because the store access was revoked (suspended,
 * removed, role disabled). Reuses the forced-logout flow of Auth.tsx:
 * clears cookies/Apollo and redirects to /login.
 */
export const revokeSession = (message: string): void => {
  if (typeof window === 'undefined') {return}

  try {
    window.sessionStorage.setItem(ACCESS_REVOKED_FLAG, message)
  } catch {
    // Storage unavailable: the generic notice is shown instead.
  }

  isLoggedVar({
    state: false,
    expired: true,
    message,
    code: 'ACCESS_REVOKED'
  })
}
