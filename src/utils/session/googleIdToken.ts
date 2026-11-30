interface GoogleCodeResponse {
  code?: string
  error?: string
}

interface GoogleCodeClient {
  requestCode: () => void
}

interface GoogleOAuth2Api {
  initCodeClient?: (config: {
    client_id: string
    scope: string
    ux_mode: 'popup'
    callback: (response: GoogleCodeResponse) => void
    error_callback?: (error: { type?: string }) => void
  }) => GoogleCodeClient
}

export class GoogleIdTokenError extends Error {
  constructor (message: string, readonly cancelled = false) {
    super(message)
    this.name = 'GoogleIdTokenError'
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_CLIENT_ID_LOGIN_GOOGLE ?? ''

/** True when the Google Identity Services script is loaded. */
export const isGoogleIdentityReady = (): boolean => {
  if (typeof window === 'undefined') {return false}
  const api = (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Api } } }).google?.accounts?.oauth2
  return Boolean(CLIENT_ID && api?.initCodeClient)
}

/**
 * Opens the Google popup and resolves with a verifiable Google ID token.
 * Authorization-code flow: the code is exchanged server side by
 * /api/google_auth (client secret never reaches the browser).
 * MUST be called synchronously from a click handler (popup blockers).
 */
export const requestGoogleIdToken = async (): Promise<string> => {
  const api = (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Api } } }).google?.accounts?.oauth2
  if (!CLIENT_ID || !api?.initCodeClient) {
    throw new GoogleIdTokenError('Google aún no está disponible. Recarga la página e inténtalo nuevamente.')
  }

  const code = await new Promise<string>((resolve, reject) => {
    const client = api.initCodeClient!({
      client_id: CLIENT_ID,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: response => {
        if (response.error || !response.code) {
          reject(new GoogleIdTokenError('Google no devolvió una credencial válida.'))
          return
        }
        resolve(response.code)
      },
      error_callback: error => {
        reject(error?.type === 'popup_closed'
          ? new GoogleIdTokenError('Cancelaste el inicio de sesión con Google.', true)
          : new GoogleIdTokenError(error?.type === 'popup_failed_to_open'
            ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes.'
            : 'No fue posible iniciar sesión con Google.'))
      }
    })
    client.requestCode()
  })

  const exchange = await fetch('/api/google_auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
    cache: 'no-store'
  })
  const result = await exchange.json().catch(() => null) as { id_token?: string, error?: string } | null
  if (!exchange.ok || !result?.id_token) {
    throw new GoogleIdTokenError(result?.error ?? 'Google no devolvió una credencial válida.')
  }
  return result.id_token
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let gisLoading: Promise<void> | null = null

/**
 * Loads Google Identity Services once (pages outside /login do not include
 * it). Resolves when `requestGoogleIdToken` can be called.
 */
export const loadGoogleIdentity = async (): Promise<void> => {
  if (typeof window === 'undefined' || isGoogleIdentityReady()) {return}
  gisLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoading = null
      reject(new GoogleIdTokenError('No fue posible cargar Google. Revisa tu conexión.'))
    }
    document.head.appendChild(script)
  })
  await gisLoading
}
