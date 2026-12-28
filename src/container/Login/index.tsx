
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
import { SupportContact } from '@/components/SupportContact'

import { getDeviceId } from '../../../apollo/getDeviceId'
import pkg from '../../../package.json'
import { Context } from '../../context/Context'
import { backendBaseUrl, isDesktopBackendUnavailable } from '../../utils/network/backendUrl'
import { buildSessionCookies, type SessionResponseData } from '../../utils/session/buildSessionCookies'
import { DEVICE_NOT_PAIRED, pairHref } from '../../utils/session/devicePairing'
import { clearNextPath, DEAD_INVITATION_MESSAGE, isDeadInvitationCode, safeNextPath, withNext } from '../../utils/session/nextPath'
import { queueSessionNotice } from '../../utils/session/sessionNotice'
import { useSetSession } from '../../utils/session/useSetSession'
import { legalLinks } from '../../utils/support/legalLinks'
import { waitForBroker } from './brokerPopup'
import styles from './styles.module.css'

const AUTH_ENDPOINT = '/api/auth'
const AUTH_BROKER_ENABLED = process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED === 'true'

const LEGAL_LINKS = legalLinks()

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

/** Signed broker assertion; Google ID tokens and decoded client claims stay out of the renderer. */
type LoginCredential =
  | { kind: 'broker', transactionId: string, assertion: string }
  | { kind: 'dev' }

interface LoginApiResponse {
  code?: string
  success?: boolean
  ok?: boolean
  message?: string
  error?: string
  data?: LoginApiData
}

interface ElectronIpcRenderer {
  invoke: (
    channel: string,
    ...args: unknown[]
  ) => Promise<unknown>
  on: (channel: string, listener: ElectronListener) => void
  removeListener: (channel: string, listener: ElectronListener) => void
}

interface ElectronListener { (event: unknown, payload?: unknown): void }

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
    return isDesktopBackendUnavailable()
      ? 'El servidor local de la aplicación aún no está disponible. Si acabas de abrirla o actualizarla, puede estar preparando la base de datos: espera unos minutos sin cerrarla. Si no entra, cierra la aplicación y vuelve a abrirla.'
      : 'El servicio de autenticación no está configurado correctamente.'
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
 * Login component for web and Electron applications.
 *
 * Session validation and expired-session cleanup are centralized
 * in the global Auth component.
 */
export const Login: React.FC<LoginProps> = () => {
  const [handleRegisterDeviceUser] = useRegisterDeviceUser()

  const {
    deleteToast,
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
  const cancelLogin = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelLogin.current?.(), [])

  const [googleCodePending, setGoogleCodePending] =
    useState(false)
  const [retryDeadline, setRetryDeadline] = useState<number | null>(null)
  const [retrySeconds, setRetrySeconds] = useState(0)
  const isLoading = loading || electronAuthPending || googleCodePending
  const googleDisabled = isLoading || !AUTH_BROKER_ENABLED || retrySeconds > 0

  useEffect(() => {
    if (retryDeadline === null) {return}

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((retryDeadline - Date.now()) / 1000))
      setRetrySeconds(remaining)
      if (remaining === 0) {setRetryDeadline(null)}
    }
    updateRemaining()
    const timer = window.setInterval(updateRemaining, 1000)
    return () => window.clearInterval(timer)
  }, [retryDeadline])

  /**
   * Displays a consistent authentication error.
   */
  const notifyLoginError = useCallback(
    (error: unknown) => {
      const message = getFriendlyErrorMessage(error)

      sendNotification({
        title: 'No fue posible iniciar sesión',
        description: message,
        backgroundColor: 'error'
      })
    },
    [sendNotification]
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

      const deviceId = await getDeviceId()

      if (!deviceId) {
        throw new Error(
          'No pudimos identificar este dispositivo. Inténtalo nuevamente.'
        )
      }

      // SECURITY: the backend verifies the broker's signed, transaction-bound
      // assertion. The browser never sends profile claims or a Google token.
      const endpoint = credential.kind === 'broker'
        ? `${AUTH_ENDPOINT}/identity/complete`
        : `${AUTH_ENDPOINT}/dev`

      // Dev login: the backend uses DEV_LOGIN_EMAIL, or this email as fallback.
      const devEmail = process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL?.trim()
      const body = credential.kind === 'broker'
        ? { transactionId: credential.transactionId, assertion: credential.assertion }
        : (devEmail ? { email: devEmail } : {})

      const requestLogin = credential.kind === 'broker'
        ? await (async () => {
            const response = await fetch(`${BACKEND_URL}${endpoint}`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body), credentials: 'include', cache: 'no-store'
            })
            const result = await response.json().catch(() => ({})) as LoginApiResponse & { code?: string }
            if (result.code === DEVICE_NOT_PAIRED) {
              // The store requires paired devices: pair this one, then sign in again.
              window.location.assign(pairHref(safeNextPath() ?? '/login'))
              return null
            }
            if (isDeadInvitationCode(result.code)) {
              clearNextPath()
              throw new Error(DEAD_INVITATION_MESSAGE)
            }
            if (!response.ok) {throw new Error(result.error || 'No fue posible completar la autenticación.')}
            return result
          })()
        : await fetchJson(
          `${BACKEND_URL}${endpoint}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            credentials: 'include'
          }
        ) as LoginApiResponse

      // Redirecting to device pairing: neither a session nor an error to report.
      if (requestLogin === null) {return}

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

      queueSessionNotice('login')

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
      doLoginFlow,
      notifyLoginError,
      wrap
    ]
  )

  /** Starts OIDC centrally and returns the credential only through a message/POST body. */
  const handleCentralGoogleLogin = (): void => {
    if (googleDisabled || loginInProgressRef.current) {return}
    const authWindow = isElectron ? null : window.open('about:blank', '_blank')
    if (!isElectron && !authWindow) {
      notifyLoginError(new Error('Permite las ventanas emergentes para continuar con Google.'))
      return
    }
    loginInProgressRef.current = true
    setElectronAuthPending(isElectron)
    setGoogleCodePending(!isElectron)
    const controller = new AbortController()
    const { signal } = controller
    let closedByUser = false
    // Allow a final postMessage from Google to arrive before treating closure as cancellation.
    let closedAt = 0
    const monitor = authWindow && window.setInterval(() => {
      if (!authWindow.closed) {return}
      closedAt ||= Date.now()
      if (Date.now() - closedAt >= 300) {
        closedByUser = true
        controller.abort()
      }
    }, 250)
    const progress = sendNotification({ title: 'Iniciando sesión', description: 'Completa la autenticación en Google.', backgroundColor: 'warning' })
    const stopWaiting = () => {
      if (monitor !== null) {window.clearInterval(monitor)}
      if (progress) {deleteToast(progress)}
      if (authWindow && !authWindow.closed) {authWindow.close()}
    }
    cancelLogin.current = () => {
      controller.abort()
      stopWaiting()
    }
    const run = async (): Promise<void> => {
      const backend = backendBaseUrl()
      if (!backend) {throw new Error('Backend URL is not configured')}
      const ipc = isElectron ? getElectronIpcRenderer() : undefined
      let desktopCallback: { callbackUrl?: string, callbackSecret?: string } = {}
      if (isElectron) {
        if (!ipc || typeof ipc.invoke !== 'function' || typeof ipc.on !== 'function' || typeof ipc.removeListener !== 'function') {
          throw new Error('No se pudo preparar el retorno seguro al escritorio.')
        }
        desktopCallback = await ipc.invoke('auth-broker:prepare') as typeof desktopCallback
      }
      const next = safeNextPath()
      const invitationToken = next?.startsWith('/invitation/')
        ? decodeURIComponent(next.slice('/invitation/'.length))
        : null
      const deviceId = await getDeviceId()
      if (!deviceId) {throw new Error('No pudimos identificar este dispositivo. Inténtalo nuevamente.')}
      const startResponse = await fetch(`${backend}${AUTH_ENDPOINT}/identity/start`, {
        signal,
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          ...(invitationToken ? { purpose: 'INVITATION', invitationToken } : { purpose: 'LOGIN' }),
          ...desktopCallback
        }),
        credentials: 'include', cache: 'no-store'
      })
      const start = await startResponse.json().catch(() => ({})) as {
        success?: boolean, error?: string, code?: string, retryAfterSeconds?: number,
        data?: { transactionId?: string, authorizationUrl?: string }
      }
      if (startResponse.status === 429) {
        const retryAfter = start.retryAfterSeconds ?? Number(startResponse.headers.get('Retry-After'))
        if (Number.isFinite(retryAfter) && retryAfter > 0) {
          setRetrySeconds(Math.ceil(retryAfter))
          setRetryDeadline(Date.now() + retryAfter * 1000)
          sendNotification({ title: 'Demasiados intentos', description: 'Espera a que termine la cuenta regresiva para volver a ingresar con Google.', backgroundColor: 'warning' })
          return
        }
      }
      const transactionId = start.data?.transactionId
      const authorizationUrl = start.data?.authorizationUrl
      if (invitationToken && isDeadInvitationCode(start.code)) {
        // Without this the login keeps resending the dead token on every attempt.
        clearNextPath()
        throw new Error(DEAD_INVITATION_MESSAGE)
      }
      if (!startResponse.ok || !transactionId || !authorizationUrl) {
        throw new Error(start.error || 'No fue posible iniciar la autenticación segura.')
      }
      const result = isElectron
        ? await (async () => {
            if (!ipc) {return null}
            return await new Promise<{ transactionId: string, assertion: string } | null>((resolve, reject) => {
              const cleanup = () => {
                clearTimeout(timeout)
                signal.removeEventListener('abort', cancel)
                ipc.removeListener('auth-broker:result', listener)
              }
              const cancel = () => {
                cleanup()
                resolve(null)
              }
              const timeout = setTimeout(() => {
                cleanup()
                resolve(null)
              }, 540_000)
              const listener: ElectronListener = (_event, payload) => {
                const result = payload as { transactionId?: unknown, assertion?: unknown, status?: unknown } | undefined
                if (result?.transactionId !== transactionId) {return}
                cleanup()
                if (result?.status !== 'success' || typeof result.transactionId !== 'string' || typeof result.assertion !== 'string') {
                  resolve(null)
                  return
                }
                resolve({ transactionId: result.transactionId, assertion: result.assertion })
              }
              signal.addEventListener('abort', cancel)
              ipc.on('auth-broker:result', listener)
              void ipc.invoke('auth-broker:open', authorizationUrl).catch(error => {
                cleanup()
                reject(error)
              })
            })
          })()
        : authWindow ? await waitForBroker(authWindow, authorizationUrl, transactionId, signal) : null
      signal.throwIfAborted()
      stopWaiting()
      cancelLogin.current = null
      if (!result) {throw new Error('La autenticación fue cancelada o venció. Inténtalo nuevamente.')}
      loginInProgressRef.current = false
      await responseGoogle({ kind: 'broker', transactionId: result.transactionId, assertion: result.assertion })
    }
    void run().catch(error => {
      if (closedByUser) {
        sendNotification({ title: 'Ingreso cancelado', description: 'Cerraste la ventana de Google. Puedes volver a intentarlo.', backgroundColor: 'warning' })
      } else if (!signal.aborted) {
        notifyLoginError(error)
      }
    }).finally(() => {
      if (cancelLogin.current) {stopWaiting()}
      cancelLogin.current = null
      loginInProgressRef.current = false
      setElectronAuthPending(false)
      setGoogleCodePending(false)
    })
  }

  /** Web and desktop use the same central OIDC transaction. */
  const handleWebGoogleLogin = (): void => handleCentralGoogleLogin()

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

        {!AUTH_BROKER_ENABLED && (
          <p className={styles.configuration_message} role='status'>
            El inicio de sesión con Google está temporalmente deshabilitado.
          </p>
        )}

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
                disabled={googleDisabled}
                styles={LOGIN_BUTTON_STYLES}
                onClick={handleCentralGoogleLogin}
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
                    disabled={googleDisabled}
                    styles={LOGIN_BUTTON_STYLES}
                    onClick={() => {
                      if (
                        isLoading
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

          {retrySeconds > 0 && (
            <div className={styles.retry_message}>
              <p role='alert'>Demasiados intentos. Espera antes de volver a iniciar sesión con Google.</p>
              <p>Tiempo restante <strong aria-label='Tiempo restante' role='timer'>
                {Math.floor(retrySeconds / 60)}:{String(retrySeconds % 60).padStart(2, '0')}
              </strong></p>
            </div>
          )}

          {/* Alternatives: invited employees, temporary access and stores that require paired devices */}
          <nav aria-label='Otras formas de ingresar' className={styles.alternatives}>
            <Link
              className={styles.alternative}
              href={safeNextPath() ? withNext('/login/password', safeNextPath() as string) : '/login/password'}
            >
              <Icon color='currentColor' icon='IconLock' size={14} />
              <span>Correo y contraseña</span>
            </Link>

            <Link className={styles.alternative} href='/login/qr'>
              <Icon color='currentColor' icon='IconQrCode' size={14} />
              <span>Código QR</span>
            </Link>

            <Link className={styles.alternative} href={pairHref(safeNextPath() ?? '/login')}>
              <Icon color='currentColor' icon='IconLink' size={14} />
              <span>Vincular dispositivo</span>
            </Link>
          </nav>

          {/* Configuration error */}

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

        <SupportContact topic='el ingreso' />

        {/* Without both documents published nothing is said to be accepted. */}
        <p className={styles.legal}>
          {LEGAL_LINKS ? (
            <>
              Al continuar, aceptas los{' '}
              <Link className={styles.legal_link} href={LEGAL_LINKS.terms} rel='noopener noreferrer' target='_blank'>
                Términos y Condiciones
              </Link>
              {' '}y la{' '}
              <Link className={styles.legal_link} href={LEGAL_LINKS.privacy} rel='noopener noreferrer' target='_blank'>
                Política de Privacidad
              </Link>
              {' '}del software.
            </>
          ) : 'Los términos y la política de privacidad de esta versión no están publicados.'}
        </p>
      </footer>
    </Column>
  </main>
)
}

export default Login
