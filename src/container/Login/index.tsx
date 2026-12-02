
'use client'

import Link from 'next/link'
import {
 fetchJson, useLoading, useRegisterDeviceUser 
} from 'npm-pkg-hook'
import {
  Button,
  Column,
  getGlobalStyle,
  Icon,
  LoadingButton
} from 'pkg-components'
import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'

import { SecurityNote } from '@/components/SecurityNote'

import { getDeviceId } from '../../../apollo/getDeviceId'
import pkg from '../../../package.json'
import { Context } from '../../context/Context'
import { backendBaseUrl } from '../../utils/network/backendUrl'
import { buildSessionCookies, type SessionResponseData } from '../../utils/session/buildSessionCookies'
import { GoogleIdTokenError, requestGoogleIdToken } from '../../utils/session/googleIdToken'
import { safeNextPath, withNext } from '../../utils/session/nextPath'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from './styles.module.css'

const AUTH_ENDPOINT = '/api/auth'
const ELECTRON_AUTH_TIMEOUT_MS = 180_000

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_CLIENT_ID_LOGIN_GOOGLE || ''


const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL

/**
 * Indicates whether the app runs in a development environment.
 */
const IS_DEV = process.env.NODE_ENV === 'development'

interface LoginProps {
  googleLoaded?: boolean

  /**
   * Enables the optional Google One Tap prompt.
   */
  enableGoogleOneTap?: boolean
}

interface LoginApiUser {
  id?: string | number
}

interface LoginApiStore {
  idStore?: string | number | null
}

interface LoginApiData {
  user?: LoginApiUser
  token?: string
  refreshToken?: string
  store?: LoginApiStore
}

/** Verifiable credential sent to the backend (never client-decoded claims). */
type LoginCredential =
  | { kind: 'google', idToken: string }
  | { kind: 'dev' }

interface LoginApiResponse {
  code?: string
  success?: boolean
  ok?: boolean
  message?: string
  error?: string
  data?: LoginApiData
}

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleIdentityApi {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
    auto_select: boolean
  }) => void
  prompt: () => void
  cancel?: () => void
}

interface GoogleIdentityGlobal {
  accounts?: {
    id?: GoogleIdentityApi
  }
}

interface ElectronUserInfo {
  name?: string
  email?: string
  sub?: string
  picture?: string
}

interface ElectronAuthPayload {
  /** Google ID token, verified again by the backend. */
  id_token?: string
  /**
   * Single-use code (desktop flow): exchanged for the verified ID token with
   * `google-auth:redeem`, so the token is never broadcast as an event.
   */
  handoff?: string
  user_info?: ElectronUserInfo
}

/** Payload of 'google-auth-error': category and a generic, non-sensitive message. */
interface ElectronAuthErrorPayload {
  code?: string
  message?: string
}

interface ElectronIpcRenderer {
  invoke: (
    channel: string,
    ...args: unknown[]
  ) => Promise<unknown>

  subscribe: (
    channel: string,
    listener: (payload: unknown) => void
  ) => () => void
}

/**
 * Returns a user-friendly error message.
 */
const getFriendlyErrorMessage = (error: unknown): string => {
  if (error instanceof Error && 'data' in error) {
    const data = error.data as LoginApiResponse | null | undefined
    const detail = data?.error || data?.message
    if (typeof detail === 'string' && detail.trim() && detail !== error.message) {
      const code = data?.code
      return typeof code === 'string' && /^GOOGLE_[A-Z_]+$/.test(code)
        ? `${detail} (${code})`
        : detail
    }
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : ''

  if (
    /failed to fetch|fetch failed|networkerror|network error|load failed/i.test(
      message
    )
  ) {
    return 'No pudimos conectar con el servidor. Verifica tu conexión e inténtalo nuevamente.'
  }

  if (/invalid user payload/i.test(message)) {
    return 'Google no devolvió los datos necesarios para iniciar sesión. Inténtalo nuevamente.'
  }

  if (/invalid login response structure/i.test(message)) {
    return 'El servidor devolvió una respuesta inesperada. Inténtalo nuevamente.'
  }

  if (/authentication timed out/i.test(message)) {
    return 'La autenticación tardó demasiado. Inténtalo nuevamente.'
  }

  if (/backend url is not configured/i.test(message)) {
    return 'El servicio de autenticación no está configurado correctamente.'
  }

  return (
    message ||
    'Ocurrió un error al iniciar sesión. Inténtalo nuevamente.'
  )
}

/**
 * Gets the Electron IPC bridge when the application runs in Electron.
 */
const getElectronIpcRenderer = ():
  | ElectronIpcRenderer
  | undefined => {
  if (typeof window === 'undefined') {
    return undefined
  }

  const electronWindow = window as unknown as {
    electron?: {
      ipcRenderer?: ElectronIpcRenderer
    }
  }

  return electronWindow.electron?.ipcRenderer
}

/**
 * Returns the Google Identity Services API when available.
 */
const getGoogleIdentityApi = ():
  | GoogleIdentityApi
  | undefined => {
  if (typeof window === 'undefined') {
    return undefined
  }

  const googleWindow = window as unknown as {
    google?: GoogleIdentityGlobal
  }

  return googleWindow.google?.accounts?.id
}

/**
 * Login component for web and Electron applications.
 *
 * Session validation and expired-session cleanup are centralized
 * in the global Auth component.
 */
export const Login: React.FC<LoginProps> = ({
  googleLoaded = false,
  enableGoogleOneTap = true
}) => {
  const [handleRegisterDeviceUser] = useRegisterDeviceUser()

  const {
    setAlertBox,
    isElectron,
    sendNotification
  } = useContext(Context)

  const [handleSession] = useSetSession()

  const { loading, wrap } = useLoading({
    delayMs: 120,
    minDurationMs: 350
  })

  const [electronAuthPending, setElectronAuthPending] =
    useState(false)

  const loginInProgressRef = useRef(false)

  const electronAuthTimeoutRef =
    useRef<ReturnType<typeof setTimeout> | null>(null)

  const [googleCodePending, setGoogleCodePending] =
    useState(false)
  const isLoading = loading || electronAuthPending || googleCodePending

  /**
   * Clears the Electron authentication timeout.
   */
  const clearElectronAuthTimeout = useCallback(() => {
    if (electronAuthTimeoutRef.current !== null) {
      clearTimeout(electronAuthTimeoutRef.current)
      electronAuthTimeoutRef.current = null
    }
  }, [])

  /**
   * Displays a consistent authentication error.
   */
  const notifyLoginError = useCallback(
    (error: unknown) => {
      const message = getFriendlyErrorMessage(error)

      setAlertBox({
        message,
        color: 'error'
      })

      sendNotification({
        title: 'No fue posible iniciar sesión',
        description: message,
        backgroundColor: 'error'
      })
    },
    [sendNotification, setAlertBox]
  )

  /**
   * Sends the login request and establishes the application session.
   *
   * @param payload - Authenticated user profile.
   */
  const doLoginFlow = useCallback(
    async (credential: LoginCredential): Promise<void> => {
      // Same host as refresh/logout, otherwise the refresh cookie is set on
      // another host (LAN) and the session dies when the access token expires.
      const BACKEND_URL = backendBaseUrl()
      if (!BACKEND_URL) {
        throw new Error('Backend URL is not configured')
      }

      if (credential.kind === 'google' && !credential.idToken) {
        throw new Error('Google no devolvió una credencial válida.')
      }

      const deviceId = await getDeviceId()

      if (!deviceId) {
        throw new Error(
          'No pudimos identificar este dispositivo. Inténtalo nuevamente.'
        )
      }

      // SECURITY: only a Google ID token (verified by the backend) proves
      // the identity; profile data decoded in the browser is never sent.
      const endpoint = credential.kind === 'google'
        ? `${AUTH_ENDPOINT}/google`
        : `${AUTH_ENDPOINT}/dev`

      // Dev login: the backend uses DEV_LOGIN_EMAIL, or this email as fallback.
      const devEmail = process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL?.trim()
      const body = credential.kind === 'google'
        ? { idToken: credential.idToken }
        : (devEmail ? { email: devEmail } : {})

      const requestLogin = await fetchJson(
        `${BACKEND_URL}${endpoint}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          credentials: 'include'
        }
      ) as LoginApiResponse

      const successfulResponse =
        requestLogin?.success === true ||
        (
          requestLogin?.success !== false &&
          requestLogin?.ok === true
        )

      if (!successfulResponse) {
        throw new Error(
          requestLogin?.error ||
          requestLogin?.message ||
          'No fue posible validar tus credenciales.'
        )
      }

      const responseData = requestLogin.data

      // Validates the payload and builds every session cookie at once.
      const { cookies, storeId } = buildSessionCookies(
        responseData as SessionResponseData
      )

      await handleSession({ cookies })

      /**
       * Device registration is supplementary.
       * A registration failure should not invalidate an otherwise
       * successful login.
       */
      try {
        if (
          typeof handleRegisterDeviceUser === 'function'
        ) {
          await handleRegisterDeviceUser({ deviceId })
        }
      } catch {
        // Continue because the session has already been established.
      }

      // A successful login also clears the previous expiration notice.
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(
          'app.session.expired'
        )

        window.sessionStorage.removeItem(
          'app.session.logout-handled'
        )
      }

      // Return to a pending invitation when the login started there.
      const destination = safeNextPath() ?? (storeId
        ? '/dashboard'
        : '/merchant')

      window.location.assign(destination)
    },
    [
      handleRegisterDeviceUser,
      handleSession
    ]
  )

  /**
   * Processes Google authentication while preventing concurrent logins.
   */
  const responseGoogle = useCallback(
    async (credential: LoginCredential): Promise<void> => {
      if (loginInProgressRef.current) {
        return
      }

      loginInProgressRef.current = true

      clearElectronAuthTimeout()
      setElectronAuthPending(false)

      try {
        await wrap(async () => {
          await doLoginFlow(credential)
        })
      } catch (error) {
        notifyLoginError(error)
      } finally {
        loginInProgressRef.current = false
        setElectronAuthPending(false)
      }
    },
    [
      clearElectronAuthTimeout,
      doLoginFlow,
      notifyLoginError,
      wrap
    ]
  )

  /**
   * Validates a Google Identity Services credential response.
   */
  const handleGoogleCredential = useCallback(
    async (
      response: GoogleCredentialResponse
    ): Promise<void> => {
      try {
        if (!response?.credential) {
          throw new Error(
            'Google no devolvió una credencial válida.'
          )
        }

        await responseGoogle({
          kind: 'google',
          idToken: response.credential
        })
      } catch (error) {
        notifyLoginError(error)
      }
    },
    [
      notifyLoginError,
      responseGoogle
    ]
  )

  /**
   * Initiates Google authentication in Electron.
   */
  const handleElectronGoogleLogin = useCallback(
    async (): Promise<void> => {
      if (
        isLoading ||
        loginInProgressRef.current
      ) {
        return
      }

      const ipcRenderer = getElectronIpcRenderer()

      if (
        !ipcRenderer ||
        typeof ipcRenderer.invoke !== 'function'
      ) {
        notifyLoginError(
          new Error(
            'No se pudo iniciar la autenticación en esta aplicación.'
          )
        )

        return
      }

      clearElectronAuthTimeout()
      setElectronAuthPending(true)

      setAlertBox({
        message:
          'Abre el navegador, selecciona tu cuenta de Google y completa la autenticación.'
      })

      sendNotification({
        title: 'Iniciando sesión',
        description:
          'Completa el proceso de autenticación en el navegador.',
        backgroundColor: 'warning'
      })

      electronAuthTimeoutRef.current = setTimeout(() => {
        electronAuthTimeoutRef.current = null
        setElectronAuthPending(false)

        const message =
          'La autenticación tardó demasiado. Inténtalo nuevamente.'

        setAlertBox({
          message,
          color: 'error'
        })

        sendNotification({
          title: 'Tiempo de espera agotado',
          description: message,
          backgroundColor: 'warning'
        })
      }, ELECTRON_AUTH_TIMEOUT_MS)

      try {
        await ipcRenderer.invoke('start-google-auth')
      } catch (error) {
        clearElectronAuthTimeout()
        setElectronAuthPending(false)
        notifyLoginError(error)
      }
    },
    [
      clearElectronAuthTimeout,
      isLoading,
      notifyLoginError,
      sendNotification,
      setAlertBox
    ]
  )

  /**
   * Registers Electron authentication listeners and removes them
   * when the component unmounts.
   */
  useEffect(() => {
    if (!isElectron) {
      return
    }

    const ipcRenderer = getElectronIpcRenderer()

    if (
      !ipcRenderer ||
      typeof ipcRenderer.subscribe !== 'function'
    ) {
      return
    }

    const resetElectronAuthentication = (): void => {
      clearElectronAuthTimeout()
      setElectronAuthPending(false)
    }

    const successListener = (payload: unknown): void => {
      const eventData = payload as
        | ElectronAuthPayload
        | undefined

      const redeem = async (): Promise<string | undefined> => {
        if (eventData?.id_token) {return eventData.id_token}
        if (!eventData?.handoff || typeof ipcRenderer.invoke !== 'function') {return undefined}
        const token: unknown = await ipcRenderer
          .invoke('google-auth:redeem', eventData.handoff)
          .catch(() => null)
        return typeof token === 'string' && token ? token : undefined
      }

      void redeem().then((idToken) => {
        if (!idToken) {
          resetElectronAuthentication()
          notifyLoginError(
            new Error(
              'La autenticación no devolvió una credencial válida de Google.'
            )
          )
          return
        }

        void responseGoogle({ kind: 'google', idToken })
      })
    }

    const errorListener = (payload: unknown): void => {
      resetElectronAuthentication()

      const detail = payload as ElectronAuthErrorPayload | undefined

      notifyLoginError(
        new Error(
          typeof detail?.message === 'string' && detail.message
            ? detail.message
            : 'No se pudo completar el inicio de sesión con Google.'
        )
      )
    }

    const cancelledListener = (): void => {
      resetElectronAuthentication()

      sendNotification({
        title: 'Inicio de sesión cancelado',
        description:
          'Puedes volver a intentarlo cuando quieras.',
        backgroundColor: 'warning'
      })
    }

    const unsubscribeSuccess = ipcRenderer.subscribe('google-auth-success', successListener)
    const unsubscribeError = ipcRenderer.subscribe('google-auth-error', errorListener)
    const unsubscribeCancelled = ipcRenderer.subscribe('google-auth-cancelled', cancelledListener)

    return () => {
      unsubscribeSuccess()
      unsubscribeError()
      unsubscribeCancelled()
    }
  }, [
    clearElectronAuthTimeout,
    isElectron,
    notifyLoginError,
    responseGoogle,
    sendNotification
  ])

  useEffect(() => clearElectronAuthTimeout, [clearElectronAuthTimeout])

  /**
   * Initializes the optional Google One Tap flow.
   */
  useEffect(() => {
    if (
      isElectron ||
      !enableGoogleOneTap ||
      !googleLoaded ||
      !GOOGLE_CLIENT_ID
    ) {
      return
    }

    const googleIdentity = getGoogleIdentityApi()

    if (!googleIdentity) {
      return
    }

    googleIdentity.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        void handleGoogleCredential(response)
      },
      auto_select: false
    })

    googleIdentity.prompt()

    return () => {
      googleIdentity.cancel?.()
    }
  }, [
    enableGoogleOneTap,
    googleLoaded,
    handleGoogleCredential,
    isElectron
  ])

  /**
   * Web Google login keeping the custom button.
   *
   * requestGoogleIdToken opens the Google popup (authorization-code flow) and
   * /api/google_auth exchanges the code server side for the Google ID token
   * that the backend verifies. Called synchronously inside the click handler
   * so popup blockers allow it.
   */
  const handleWebGoogleLogin = (): void => {
    requestGoogleIdToken()
      .then(async idToken => {
        setGoogleCodePending(false)
        await responseGoogle({ kind: 'google', idToken })
      })
      .catch(error => {
        setGoogleCodePending(false)
        if (error instanceof GoogleIdTokenError && error.cancelled) {
          sendNotification({
            title: 'Inicio de sesión cancelado',
            description: 'Puedes volver a intentarlo cuando quieras.',
            backgroundColor: 'warning'
          })
          return
        }
        notifyLoginError(error)
      })
    setGoogleCodePending(true)
  }

  /**
   * Development-only quick login using mock credentials.
   */
  const handleDevQuickLogin = async (): Promise<void> => {
    // Backend: POST /api/auth/dev, only outside production with ALLOW_DEV_LOGIN.
    await responseGoogle({ kind: 'dev' })
  }

const LOGIN_BUTTON_STYLES: React.CSSProperties = {
  width: '100%',
  minWidth: 0,
  minHeight: 'var(--spacing-5xl)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'var(--spacing-md)',
  padding: 'var(--spacing-lg) var(--spacing-xl)',
  border: 'var(--border-width-xs) solid var(--login-button-border)',
  borderRadius: 'var(--border-radius-xs)',
  backgroundColor: 'var(--login-button-background)',
  color: 'var(--login-button-color)',
  boxShadow: 'var(--login-button-shadow)',
  boxSizing: 'border-box'
}

return (
  <main className={styles.container}>
    <div
      className={styles.card}
      aria-hidden='true'
    />

    <Column
      as='section'
      className={styles.form_login}
    >
      {/* Introduction */}
      <header className={styles.intro}>
        <h1 className={styles.intro_title}>
          ¡Falta poco para iniciar tus ventas!
        </h1>

        <p className={styles.intro_description}>
          Accede a tu cuenta para administrar tu negocio y
          comenzar a vender.
        </p>
      </header>

      {/* Authentication */}
      <div className={styles.login_section}>
        <h2 className={styles.login_title}>
          ¿Cómo deseas continuar?
        </h2>

        <div className={styles.login_actions}>
          {/* Google authentication */}
          <div
            className={`
              ${styles.button_slot}
              ${styles.google_action}
            `}
          >
            {isElectron ? (
              <Button
                border='none'
                disabled={isLoading}
                styles={LOGIN_BUTTON_STYLES}
                onClick={() => {
                  void handleElectronGoogleLogin()
                }}
                type='button'
              >
                <span className={styles.button_content}>
                  {isLoading ? (
                    <LoadingButton
                      color={getGlobalStyle(
                        '--color-primary-red'
                      )}
                    />
                  ) : (
                    <>
                      <Icon
                        icon='IconGoogleFullColor'
                        size={24}
                      />

                      <span className={styles.button_label}>
                        Continuar con Google
                      </span>
                    </>
                  )}
                </span>
              </Button>
            ) : (
                  <Button
                    color='black'
                    disabled={
                      !googleLoaded ||
                      isLoading ||
                      !GOOGLE_CLIENT_ID
                    }
                    styles={LOGIN_BUTTON_STYLES}
                    onClick={() => {
                      if (
                        isLoading ||
                        !GOOGLE_CLIENT_ID
                      ) {
                        return
                      }

                      handleWebGoogleLogin()
                    }}
                    type='button'
                  >
                    <span className={styles.button_content}>
                      {isLoading ? (
                        <LoadingButton
                          color={getGlobalStyle(
                            '--color-primary-red'
                          )}
                        />
                      ) : (
                        <>
                          <Icon
                            icon='IconGoogleFullColor'
                            size={24}
                          />

                          <span className={styles.button_label}>
                            Continuar con Google
                          </span>
                        </>
                      )}
                    </span>
                  </Button>
            )}
          </div>

          {/* Employees activated by invitation */}
          <Link
            className={styles.password_link}
            href={safeNextPath() ? withNext('/login/password', safeNextPath() as string) : '/login/password'}
          >
            Ingresar con correo y contraseña
          </Link>

          {/* Temporary employee access (camera or direct link) */}
          <Link className={styles.password_link} href='/login/qr'>
            Ingresar con código QR
          </Link>

          {/* Configuration error */}
          {!GOOGLE_CLIENT_ID && !isElectron && (
            <p
              className={styles.configuration_message}
              role='alert'
            >
              El inicio de sesión con Google no está configurado.
              Contacta al administrador.
            </p>
          )}

          {/* Electron authentication status */}
          {electronAuthPending && (
            <p
              className={styles.login_status}
              role='status'
              aria-live='polite'
            >
              Esperando la confirmación de Google...
            </p>
          )}

          {/* Authentication status */}
          {loading && (
            <p
              className={styles.login_status}
              role='status'
              aria-live='polite'
            >
              Verificando tus credenciales...
            </p>
          )}

          {/* Development authentication */}
          {IS_DEV && (
            <div
              className={`
                ${styles.button_slot}
                ${styles.dev_action}
              `}
            >
              <Button
                border='none'
                disabled={isLoading}
                styles={LOGIN_BUTTON_STYLES}
                onClick={() => {
                  void handleDevQuickLogin()
                }}
                type='button'
              >
                <span className={styles.button_content}>
                  {isLoading ? (
                    <LoadingButton
                      color={getGlobalStyle(
                        '--color-text-black'
                      )}
                    />
                  ) : (
                    <span className={styles.button_label}>
                      Ingreso rápido (DEV)
                    </span>
                  )}
                </span>
              </Button>
            </div>
          )}
        </div>
      </div>

      <SecurityNote />

      {/* Footer */}
      <footer className={styles.footer}>
        <span className={styles.version}>
          Versión {pkg?.version ?? ''}
        </span>

        <p className={styles.legal}>
          Al continuar, aceptas los{' '}

          {TERMS_URL ? (
            <Link
              href={TERMS_URL}
              target='_blank'
              rel='noopener noreferrer'
              className={styles.legal_link}
            >
              Términos y Condiciones
            </Link>
          ) : (
            <span className={styles.legal_unavailable}>
              Términos y Condiciones
            </span>
          )}

          {' '}y la{' '}

          {PRIVACY_URL ? (
            <Link
              href={PRIVACY_URL}
              target='_blank'
              rel='noopener noreferrer'
              className={styles.legal_link}
            >
              Política de Privacidad
            </Link>
          ) : (
            <span className={styles.legal_unavailable}>
              Política de Privacidad
            </span>
          )}

          {' '}del software.
        </p>
      </footer>
    </Column>
  </main>
)
}

export default Login
