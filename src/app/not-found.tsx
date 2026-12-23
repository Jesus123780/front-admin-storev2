'use client'

import { usePathname, useRouter } from 'next/navigation'
import {
  Column,
  EmptyData,
  getGlobalStyle,
  Portal,
  ROUTES,
  Text
} from 'pkg-components'
import React, {
 useCallback, 
 useEffect, 
 useMemo, 
 useState
} from 'react'

import { canGoBackInApp } from '@/utils/routes/canGoBackInApp'

interface NotFoundProps {
  /** Ruta interna opcional a la que se debe navegar al salir del 404. */
  redirectTo?: string
}

const normalizePath = (value: string): string => {
  const path = value.trim()
  if (!path) {return ROUTES.index}

  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`
  const withoutTrailingSlashes = withLeadingSlash.replace(/\/+$/, '')
  return withoutTrailingSlashes || ROUTES.index
}

/**
 * Solo acepta destinos internos. Evita pasar URLs externas o javascript: al router.
 */
const getSafeInternalPath = (value?: string): string | null => {
  if (typeof value !== 'string' || value.trim() === '') {return null}

  const path = value.trim()
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return null
  }

  return path
}

const NotFound: React.FC<NotFoundProps> = ({ redirectTo }) => {
  const router = useRouter()
  const pathname = usePathname() || ROUTES.index
  const [isNavigating, setIsNavigating] = useState(false)

  const currentPath = useMemo(() => normalizePath(pathname), [pathname])
  const safeRedirectTo = useMemo(
    () => getSafeInternalPath(redirectTo),
    [redirectTo]
  )

  // No asumimos que el dashboard tenga una forma concreta.
  // Si la URL solicitada no es / ni /login, intentamos regresar a la
  // página anterior, siempre que exista historial del navegador.
  const isRootOrLogin =
    currentPath === normalizePath(ROUTES.index) ||
    currentPath === normalizePath(ROUTES.login)

  // Tras montar (el servidor no conoce el historial) y solo si la entrada previa
  // es de esta misma app: llegar desde el correo o una ventana nueva de Electron
  // y pulsar "volver" sacaría al usuario de la aplicación o no haría nada.
  const [hasInAppHistory, setHasInAppHistory] = useState(false)
  useEffect(() => { setHasInAppHistory(canGoBackInApp()) }, [])
  const canGoBack = !isRootOrLogin && hasInAppHistory

  const buttonLabel = safeRedirectTo
    ? 'Continuar'
    : canGoBack
      ? 'Volver a la página anterior'
      : 'Ir al inicio'

  const handleRedirect = useCallback(() => {
    if (isNavigating) {return}
    setIsNavigating(true)

    // Una ruta explícita y segura tiene prioridad, incluso si es "/".
    if (safeRedirectTo) {
      router.replace(safeRedirectTo)
      return
    }

    // Si estamos ante una ruta interna desconocida, vuelve a la página
    // anterior en vez de enviar automáticamente al usuario a "/".
    if (canGoBack) {
      router.back()
      return
    }

    // Fallback consistente cuando no hay una página previa útil.
    // /home no existe en esta app: el inicio real es el dashboard (sin sesión, el middleware lleva a /login).
    router.replace(ROUTES.dashboard)
  }, [canGoBack, isNavigating, router, safeRedirectTo])

  return (
    <Portal>
      <Column
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: getGlobalStyle('--z-index-high'),
          minHeight: '100vh',
          width: '100%',
          boxSizing: 'border-box',
          overflowY: 'auto',
          justifyContent: 'center',
          alignItems: 'center',
          padding: getGlobalStyle('--spacing-5xl'),
          backgroundColor: getGlobalStyle('--color-base-white')
        }}
      >
        <EmptyData
          variant='lost'
          height={320}
          width={320}
          title='Página no encontrada'
          description='No encontramos esta página. Puede que el enlace esté desactualizado o que la dirección se haya escrito incorrectamente.'
          showAction
          actionLabel={isNavigating ? 'Redirigiendo...' : buttonLabel}
          onClick={handleRedirect}
        />

        <Text
          color='gray'
          size='sm'
          styles={{
            marginTop: getGlobalStyle('--spacing-md'),
            overflowWrap: 'anywhere'
          }}
        >
          {currentPath}
        </Text>
      </Column>
    </Portal>
  )
}

export default NotFound
