
'use client'

import Link from 'next/link'
import {
  encryptSession,
  fetchJson,
  useLoading,
  useRegisterDeviceUser,
  useSetSession
} from 'npm-pkg-hook'
import {
  Button,
  Column,
  getGlobalStyle,
  GoogleLogin,
  Icon,
  LoadingButton,
  ROUTES,
  Text
} from 'pkg-components'
import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'

import { getDeviceId } from '../../../apollo/getDeviceId'
import pkg from '../../../package.json'
import { Context } from '../../context/Context'
import { decodeToken } from '../../utils'
import styles from './styles.module.css'

const AUTH_ENDPOINT = '/api/auth'
const ELECTRON_AUTH_TIMEOUT_MS = 180_000

const SESSION_COOKIE_NAME =
  process.env.NEXT_PUBLIC_SESSION_NAME || 'session_name'

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_CLIENT_ID_LOGIN_GOOGLE || ''

const BACKEND_URL =
  process.env.NEXT_PUBLIC_URL_BACK_SERVER?.replace(/\/+$/, '') || ''

const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL

/**
 * Indicates whether the app runs in a development environment.
 */
const IS_DEV = process.env.NODE_ENV === 'development'

/**
 * Mock credentials used by the development-only quick login.
 */
const DEV_LOGIN_EMAIL =
  process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL ||
  'prueba_local_41@local.test'

const DEV_LOGIN_ID =
  process.env.NEXT_PUBLIC_DEV_LOGIN_ID || 'dev-user-local'

interface LoginProps {
  googleLoaded?: boolean

  /**
   * Enables the optional Google One Tap prompt.
   */
  enableGoogleOneTap?: boolean
}

interface AuthUser {
  name?: string
  username?: string
  lastName?: string
  email: string
  id?: string
  image?: string
  imageUrl?: string
  locationFormat?: unknown[]
}

interface UserPayload {
  user: AuthUser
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

interface LoginApiResponse {
  success?: boolean
  ok?: boolean
  message?: string
  data?: LoginApiData
}

interface GoogleLoginProfile {
  name?: string
  email?: string
  familyName?: string
  googleId?: string
  imageUrl?: string
}

interface GoogleLoginResult {
  profileObj?: GoogleLoginProfile
  tokenId?: string
}

interface GoogleClaims {
  name?: string
  family_name?: string
  email?: string
  sub?: string
  picture?: string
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
  user_info?: ElectronUserInfo
}

type ElectronListener = (
  event: unknown,
  payload?: unknown
) => void

interface ElectronIpcRenderer {
  invoke: (
    channel: string,
    ...args: unknown[]
  ) => Promise<unknown>

  on: (
    channel: string,
    listener: ElectronListener
  ) => void

  removeListener: (
    channel: string,
    listener: ElectronListener
  ) => void
}

/**
 * Normalizes a string or numeric identifier.
 */
const normalizeIdentifier = (value: unknown): string => {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return String(value)
  }

  return ''
}

/**
 * Returns a user-friendly error message.
 */
const getFriendlyErrorMessage = (error: unknown): string => {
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

  const isLoading = loading || electronAuthPending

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
    async (payload: UserPayload): Promise<void> => {
      const user = payload?.user

      const email = user?.email?.trim()
      const userId = normalizeIdentifier(user?.id)

      if (!email || !userId) {
        throw new Error('Invalid user payload')
      }

      if (!BACKEND_URL) {
        throw new Error('Backend URL is not configured')
      }

      const deviceId = await getDeviceId()

      if (!deviceId) {
        throw new Error(
          'No pudimos identificar este dispositivo. Inténtalo nuevamente.'
        )
      }

      const name =
        user.name?.trim() ||
        email.split('@')[0] ||
        'Usuario'

      const body = {
        name,
        username: user.username?.trim() || name,
        lastName: user.lastName?.trim() || name,
        email,

        // Preserved for compatibility with the current backend.
        // This value must never be treated as proof of Google identity.
        password: userId,

        locationFormat: user.locationFormat ?? [],

        useragent:
          typeof navigator !== 'undefined'
            ? navigator.userAgent
            : null,

        deviceId,
        imageUrl: user.imageUrl ?? user.image ?? ''
      }

      const requestLogin = await fetchJson(
        `${BACKEND_URL}${AUTH_ENDPOINT}`,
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
          requestLogin?.message ||
          'No fue posible validar tus credenciales.'
        )
      }

      const responseData = requestLogin.data
      const userResponse = responseData?.user

      const token = normalizeIdentifier(
        responseData?.token
      )

      const authenticatedUserId = normalizeIdentifier(
        userResponse?.id
      )

      if (
        !userResponse ||
        !token ||
        !authenticatedUserId
      ) {
        throw new Error(
          'Invalid login response structure'
        )
      }

      const storeId = normalizeIdentifier(
        responseData?.store?.idStore
      )

      const refreshToken = normalizeIdentifier(
        responseData?.refreshToken
      )

      const encryptedData = encryptSession(
        JSON.stringify(responseData)
      )

      if (!encryptedData) {
        throw new Error(
          'No fue posible preparar la sesión del usuario.'
        )
      }

      /**
       * Save the session in one operation to avoid partial session state.
       * Empty values also prevent stale merchant/store identifiers from
       * surviving a subsequent login without a store.
       */
      const cookies = [
        {
          name: 'restaurant',
          value: storeId
        },
        {
          name: 'merchant',
          value: storeId
        },
        {
          name: 'usuario',
          value: authenticatedUserId
        },
        {
          name: 'session',
          value: token
        },
        {
          name: 'refreshToken',
          value: refreshToken
        },
        {
          name: SESSION_COOKIE_NAME,
          value: encryptedData
        }
      ]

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

      const destination = storeId
        ? '/dashboard'
        : '/merchant'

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
    async (payload: UserPayload): Promise<void> => {
      if (loginInProgressRef.current) {
        return
      }

      loginInProgressRef.current = true

      clearElectronAuthTimeout()
      setElectronAuthPending(false)

      try {
        await wrap(async () => {
          await doLoginFlow(payload)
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

        const claims = decodeToken(
          response.credential
        ) as GoogleClaims

        if (!claims?.email || !claims?.sub) {
          throw new Error(
            'Google no devolvió los datos necesarios para iniciar sesión.'
          )
        }

        const userName =
          claims.name ||
          claims.email.split('@')[0]

        await responseGoogle({
          user: {
            name: userName,
            username: userName,
            lastName:
              claims.family_name || userName,
            email: claims.email,
            id: claims.sub,
            image: claims.picture,
            imageUrl: claims.picture,
            locationFormat: []
          }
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
      typeof ipcRenderer.on !== 'function' ||
      typeof ipcRenderer.removeListener !== 'function'
    ) {
      return
    }

    const resetElectronAuthentication = (): void => {
      clearElectronAuthTimeout()
      setElectronAuthPending(false)
    }

    const successListener: ElectronListener = (
      _event,
      payload
    ) => {
      const eventData = payload as
        | ElectronAuthPayload
        | undefined

      const userInfo = eventData?.user_info

      if (
        !userInfo?.email ||
        !userInfo?.sub
      ) {
        resetElectronAuthentication()

        notifyLoginError(
          new Error(
            'La autenticación no devolvió los datos necesarios del usuario.'
          )
        )

        return
      }

      const userName =
        userInfo.name ||
        userInfo.email.split('@')[0]

      void responseGoogle({
        user: {
          name: userName,
          username: userName,
          lastName: userName,
          email: userInfo.email,
          id: userInfo.sub,
          image: userInfo.picture,
          imageUrl: userInfo.picture,
          locationFormat: []
        }
      })
    }

    const errorListener: ElectronListener = () => {
      resetElectronAuthentication()

      notifyLoginError(
        new Error(
          'No se pudo completar el inicio de sesión con Google.'
        )
      )
    }

    const cancelledListener: ElectronListener = () => {
      resetElectronAuthentication()

      sendNotification({
        title: 'Inicio de sesión cancelado',
        description:
          'Puedes volver a intentarlo cuando quieras.',
        backgroundColor: 'warning'
      })
    }

    ipcRenderer.on(
      'google-auth-success',
      successListener
    )

    ipcRenderer.on(
      'google-auth-error',
      errorListener
    )

    ipcRenderer.on(
      'google-auth-cancelled',
      cancelledListener
    )

    return () => {
      ipcRenderer.removeListener(
        'google-auth-success',
        successListener
      )

      ipcRenderer.removeListener(
        'google-auth-error',
        errorListener
      )

      ipcRenderer.removeListener(
        'google-auth-cancelled',
        cancelledListener
      )

      clearElectronAuthTimeout()
    }
  }, [
    clearElectronAuthTimeout,
    isElectron,
    notifyLoginError,
    responseGoogle,
    sendNotification
  ])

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
   * Handles the legacy Google login button response.
   */
  const handleWebGoogleSuccess = async (
    response: unknown
  ): Promise<void> => {
    const googleResponse =
      response as GoogleLoginResult

    const profile = googleResponse?.profileObj

    const email = profile?.email?.trim()

    const googleId = normalizeIdentifier(
      profile?.googleId
    )

    if (!email || !googleId) {
      notifyLoginError(
        new Error(
          'Google no devolvió los datos necesarios para iniciar sesión.'
        )
      )

      return
    }

    const name =
      profile?.name?.trim() ||
      email.split('@')[0]

    await responseGoogle({
      user: {
        name,
        username: name,
        lastName: profile?.familyName || name,
        email,
        id: googleId,
        image: profile?.imageUrl,
        imageUrl: profile?.imageUrl,
        locationFormat: []
      }
    })
  }

  /**
   * Development-only quick login using mock credentials.
   */
  const handleDevQuickLogin = async (): Promise<void> => {
    const name =
      DEV_LOGIN_EMAIL.split('@')[0] ||
      'Usuario Dev'

    await responseGoogle({
      user: {
        name,
        username: name,
        lastName: name,
        email: DEV_LOGIN_EMAIL,
        id: DEV_LOGIN_ID,
        locationFormat: []
      }
    })
  }
const DEV_LOGIN_ID =
  process.env.NEXT_PUBLIC_DEV_LOGIN_ID || 'dev-user-local'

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

interface LoginProps {
  googleLoaded?: boolean
  enableGoogleOneTap?: boolean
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
              <GoogleLogin
                clientId={GOOGLE_CLIENT_ID}
                onSuccess={(response) => {
                  void handleWebGoogleSuccess(response)
                }}
                onFailure={(error) => {
                  const authError = error as {
                    error?: string
                  } | null

                  if (
                    authError?.error === 'popup_closed_by_user' ||
                    authError?.error === 'user_cancelled'
                  ) {
                    return
                  }

                  notifyLoginError(error)
                }}
                onPopupClosed={(reason: string) => {
                  if (reason !== 'user') {
                    return
                  }

                  sendNotification({
                    title: 'Inicio de sesión cancelado',
                    description:
                      'Puedes volver a intentarlo cuando quieras.',
                    backgroundColor: 'warning'
                  })
                }}
                render={({ onClick, disabled }) => (
                  <Button
                    color='black'
                    disabled={
                      disabled ||
                      isLoading ||
                      !GOOGLE_CLIENT_ID
                    }
                    styles={LOGIN_BUTTON_STYLES}
                    onClick={() => {
                      if (
                        disabled ||
                        isLoading ||
                        !GOOGLE_CLIENT_ID
                      ) {
                        return
                      }

                      onClick()
                    }}
                    type='button'
                  >
                    <span className={styles.button_content}>
                      {loading ? (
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
              />
            )}
          </div>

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
