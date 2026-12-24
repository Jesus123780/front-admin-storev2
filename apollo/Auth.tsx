
import {
  gql,
  useQuery,
  useReactiveVar
} from '@apollo/client'
import {
  usePathname,
  useRouter,
  useSearchParams
} from 'next/navigation'
import { useLogout } from 'npm-pkg-hook'
import { ROUTES } from 'pkg-components'
import React, {
  Fragment,
  useContext,
  useEffect,
  useRef
} from 'react'

import { Context } from '@/context/Context'

import { ACCESS_REVOKED_FLAG } from '../src/utils/access/revokeSession'
import { isPublicPath } from '../src/utils/publicRoutes'
import { clearSessionCookies } from '../src/utils/session/sessionCookies'
import { isLoggedVar } from './helpers/is-logged-var'
import {
  hasSessionTraces,
  SESSION_EXPIRED_ROUTES,
  shouldExpireSessionAt
} from './helpers/session-presence'
import {
  getAccessToken,
  hasUsableAccessToken,
  refreshSession,
  shouldProactivelyRefresh
} from './helpers/session-token'

/** How often the open tab checks whether the access token needs a refresh. */
const PROACTIVE_REFRESH_INTERVAL_MS = 30_000

/**
 * Query param usado para avisar que la sesión expiró.
 */
const SESSION_EXPIRED_PARAM = 'sessionExpired'

/**
 * Marca utilizada para mostrar la notificación una sola vez.
 */
const SESSION_EXPIRED_FLAG = 'app.session.expired'

/**
 * Marca que indica que el logout por expiración ya fue procesado.
 *
 * Es independiente de SESSION_EXPIRED_FLAG porque la notificación
 * puede consumir su propia marca antes de terminar la navegación.
 */
const SESSION_LOGOUT_HANDLED_FLAG = 'app.session.logout-handled'

/**
 * Consulta local de Apollo.
 * Se declara fuera del componente para conservar su referencia.
 */
const QUERY_DATA_LOGGING = gql`
  query IsUserLoggedIn {
    isLogged @client
  }
`

interface AuthProps {
  readonly children: React.ReactNode
}

export default function Auth({ children }: AuthProps) {
  // ROUTING
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()

  // AUTH
  const { onClickLogout } = useLogout({})
  const loggedState = useReactiveVar(isLoggedVar)

  // CONTEXT
  const { sendNotification } = useContext(Context)

  // QUERIES
  const { data: dataLogged } = useQuery(QUERY_DATA_LOGGING)

  // REFS
  const verificationQueueRef = useRef<Promise<void>>(
    Promise.resolve()
  )

  const lastVerificationPathRef = useRef<string | null>(null)

  const logoutInProgressRef = useRef(false)

  const notificationHandledRef = useRef(false)

  /**
   * Responde si el logout por expiración ya fue procesado
   * en esta pestaña y todavía no se ha establecido una sesión nueva.
   */
  const isExpiredLogoutHandled = (): boolean => {
    if (globalThis.window === undefined) {
      return false
    }

    return (
      globalThis.sessionStorage.getItem(
        SESSION_LOGOUT_HANDLED_FLAG
      ) === 'true'
    )
  }

  /**
   * Marca la sesión como activa y elimina la marca del logout anterior.
   */
  const markSessionAsActive = (): void => {
    if (globalThis.window !== undefined) {
      globalThis.sessionStorage.removeItem(
        SESSION_LOGOUT_HANDLED_FLAG
      )
    }

    isLoggedVar({
      state: true,
      expired: false,
      message: 'Sesión activa',
      code: 200
    })
  }

  /**
   * Valida la sesión al montar la aplicación y al cambiar de ruta.
   *
   * Los cambios en searchParams no vuelven a ejecutar esta validación.
   * Las validaciones se encolan para evitar que dos rutas ejecuten
   * simultáneamente el mismo proceso de autenticación.
   */
  useEffect(() => {
    if (!pathname) {
      return
    }

    // Evita repetir la validación en renders de la misma ruta.
    if (lastVerificationPathRef.current === pathname) {
      return
    }

    lastVerificationPathRef.current = pathname

    const verifySession = async (): Promise<void> => {
      try {
        // Después de un logout forzado no debemos volver a validar
        // la misma sesión desde las rutas públicas.
        if (
          SESSION_EXPIRED_ROUTES.has(pathname) &&
          isExpiredLogoutHandled()
        ) {
          return
        }

        // La sesión ya está vigente.
        if (hasUsableAccessToken()) {
          markSessionAsActive()
          return
        }

        // Sin rastro de sesión (visitante anónimo) no hay nada que recuperar:
        // no se llama al backend. Una página privada lleva al ingreso, sin
        // aviso de expiración porque no había sesión.
        const hadSession = hasSessionTraces(getAccessToken())
        if (!hadSession) {
          if (!isPublicPath(pathname)) {router.replace(ROUTES.login)}
          return
        }

        // Intentamos recuperar la sesión con el refresh token HttpOnly.
        // Un error de red/5xx lanza: se conserva la sesión (ver catch).
        const refreshed = await refreshSession()

        if (refreshed) {
          markSessionAsActive()
          return
        }

        // El refresh falló. En una ruta pública ajena a /login (invitación,
        // registro, recuperar contraseña...) son cookies residuales: se
        // limpian sin expirar ni redirigir, el visitante conserva la página.
        if (!shouldExpireSessionAt(pathname)) {
          clearSessionCookies()
          return
        }

        isLoggedVar({
          state: false,
          expired: true,
          message: 'La sesión ha expirado',
          code: 403
        })
      } catch (error) {
        // Conservamos el comportamiento existente para errores
        // explícitos de validación.
        if (typeof error === 'string') {
          if (!shouldExpireSessionAt(pathname)) {
            try { clearSessionCookies() } catch { /* cookies no disponibles */ }
            return
          }

          isLoggedVar({
            state: false,
            expired: true,
            message: 'Error validating session',
            code: 500
          })
        }
      }
    }

    // Encola la validación. Esto evita que los cambios rápidos de ruta
    // provoquen varias llamadas concurrentes.
    const previousValidation = verificationQueueRef.current

    const nextValidation = previousValidation.then(
      verifySession,
      verifySession
    )

    verificationQueueRef.current = nextValidation.catch(() => {
      // Evita que un error deje bloqueada la cola.
    })
  }, [pathname, router])

  /**
   * Refresh PROACTIVO:
   *
   * - Al montar la aplicación.
   * - Cuando la pestaña vuelve a estar visible.
   * - Cada 30 s mientras la pestaña está visible (tokens de 15 min).
   *
   * No intenta refrescar nuevamente una sesión cuyo logout ya
   * fue procesado y que está en una ruta pública.
   */
  useEffect(() => {
    if (globalThis.window === undefined) {
      return
    }

    const proactiveRefresh = async (): Promise<void> => {
      if (
        SESSION_EXPIRED_ROUTES.has(pathname ?? '') &&
        isExpiredLogoutHandled()
      ) {
        return
      }

      if (!getAccessToken()) {
        return
      }

      if (!shouldProactivelyRefresh()) {
        return
      }

      try {
        await refreshSession()
      } catch {
        // La validación principal de sesión es responsable
        // de determinar si corresponde cerrar la sesión.
      }
    }

    void proactiveRefresh()

    const onVisibilityChange = (): void => {
      if (globalThis.document.visibilityState === 'visible') {
        void proactiveRefresh()
      }
    }

    globalThis.document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    )

    // Access tokens are short-lived (15 min): refresh shortly before expiry
    // while the tab is open, not only on mount/visibility. Cheap: it only
    // decodes the token's `exp` until the refresh window is reached.
    const interval = globalThis.setInterval(() => {
      if (globalThis.document.visibilityState === 'visible') {
        void proactiveRefresh()
      }
    }, PROACTIVE_REFRESH_INTERVAL_MS)

    return () => {
      globalThis.clearInterval(interval)
      globalThis.document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      )
    }
  }, [])

  /**
   * Logout automático cuando la sesión expira.
   *
   * El ref impide que el mismo logout se ejecute más de una vez,
   * incluso si onClickLogout cambia de referencia entre renders.
   */
  useEffect(() => {
    if (!loggedState?.expired) {
      // Una sesión nueva permite volver a procesar futuras expiraciones.
      if (loggedState?.state) {
        logoutInProgressRef.current = false
      }

      return
    }

    if (logoutInProgressRef.current) {
      return
    }

    logoutInProgressRef.current = true

    const forceLogout = async (): Promise<void> => {
      try {
        if (globalThis.window !== undefined) {
          // Marcamos ambas condiciones antes de limpiar el store.
          // Así ningún render intermedio vuelve a validar la sesión.
          globalThis.sessionStorage.setItem(
            SESSION_EXPIRED_FLAG,
            'true'
          )

          globalThis.sessionStorage.setItem(
            SESSION_LOGOUT_HANDLED_FLAG,
            'true'
          )
        }

        // Limpia cookies y Apollo sin delegar la redirección.
        await onClickLogout?.({
          redirect: false
        })
      } catch {
        // Aunque falle el logout interno, continuamos con el flujo
        // de navegación y evitamos repetir el proceso.
      } finally {
        // El logout sin redirección no pasa por /api/auth/signout: el comercio y el nombre de sesión
        // sobrevivían y el siguiente ingreso consultaba un comercio ajeno (pantalla vacía).
        try { clearSessionCookies() } catch { /* cookies no disponibles */ }

        // Reset del estado reactivo.
        isLoggedVar({
          state: false,
          expired: false,
          message: '',
          code: ''
        })

        const targetUrl =
          `${ROUTES.login}?${SESSION_EXPIRED_PARAM}=true`

        // Evita navegar innecesariamente a la misma URL.
        const alreadyAtTarget =
          pathname === ROUTES.login &&
          searchParams?.get(SESSION_EXPIRED_PARAM) === 'true'

        if (!alreadyAtTarget) {
          router.replace(targetUrl)
        }
      }
    }

    void forceLogout()
  }, [
    loggedState?.expired,
    loggedState?.state,
    onClickLogout,
    pathname,
    router,
    searchParams
  ])

  /**
   * Notificación de sesión expirada.
   *
   * Se muestra una sola vez, independientemente de si la señal
   * llegó mediante el query param o sessionStorage.
   */
  useEffect(() => {
    if (globalThis.window === undefined) {
      return
    }

    if (!SESSION_EXPIRED_ROUTES.has(pathname ?? '')) {
      return
    }

    const hasParam =
      searchParams?.get(SESSION_EXPIRED_PARAM) === 'true'

    const hasFlag =
      globalThis.sessionStorage.getItem(
        SESSION_EXPIRED_FLAG
      ) === 'true'

    // Cuando ya no hay señal, permitimos una futura notificación.
    if (!hasParam && !hasFlag) {
      notificationHandledRef.current = false
      return
    }

    if (notificationHandledRef.current) {
      return
    }

    // Se marca antes de notificar para evitar duplicaciones
    // provocadas por renders del contexto.
    notificationHandledRef.current = true

    globalThis.sessionStorage.removeItem(
      SESSION_EXPIRED_FLAG
    )

    // Access revoked in real time (employee suspended/removed) has its own notice.
    const revokedMessage = globalThis.sessionStorage.getItem(ACCESS_REVOKED_FLAG)

    if (revokedMessage) {
      globalThis.sessionStorage.removeItem(ACCESS_REVOKED_FLAG)
    }

    sendNotification?.(revokedMessage
      ? {
          title: 'Acceso suspendido',
          description: `${revokedMessage} Si crees que es un error, contacta al administrador del comercio.`,
          backgroundColor: '#E74C3C',
          position: 'top-right'
        }
      : {
          title: 'Sesión expirada',
          description:
            'Tu sesión ha expirado. Inicia sesión nuevamente.',
          backgroundColor: '#E74C3C',
          position: 'top-right'
        })

    // Limpiamos únicamente el parámetro de sesión expirada
    // y conservamos los demás parámetros de la URL.
    if (hasParam) {
      const newParams = new URLSearchParams(
        searchParams?.toString() ?? ''
      )

      newParams.delete(SESSION_EXPIRED_PARAM)

      const queryString = newParams.toString()

      router.replace(
        queryString
          ? `${pathname}?${queryString}`
          : pathname
      )
    }
  }, [
    pathname,
    searchParams,
    router,
    sendNotification
  ])

  /**
   * Log de diagnóstico de Apollo.
   */
  useEffect(() => {
    const response = dataLogged?.isLogged

    if (
      response?.message &&
      Number(response.code) >= 500
    ) {
      // eslint-disable-next-line no-console
      console.log(response.message)
    }
  }, [dataLogged?.isLogged])

  return (
    <Fragment>
      {children}
    </Fragment>
  )
}
