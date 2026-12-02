'use client'

import { usePathname, useRouter } from 'next/navigation'
import { getGlobalStyle, Icon } from 'pkg-components'
import { useEffect, useRef } from 'react'

import styles from './styles.module.css'

const LAST_KEY = 'auth:last-path'
/** Una marca más vieja no prueba que la entrada previa del historial siga siendo del flujo. */
export const FLOW_MAX_AGE_MS = 10 * 60 * 1000

interface LastPath {
  path: string
  at: number
}

const readLastPath = (): LastPath | null => {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(LAST_KEY) ?? 'null') as Partial<LastPath> | null
    return typeof parsed?.path === 'string' && typeof parsed.at === 'number' ? { path: parsed.path, at: parsed.at } : null
  } catch {
    return null
  }
}

/** Procedencia del documento actual: sin referrer, misma app u otro sitio (p. ej. el webmail). */
const referrerOrigin = (): 'none' | 'same' | 'external' => {
  if (document.referrer === '') {return 'none'}
  try {
    return new URL(document.referrer).origin === window.location.origin ? 'same' : 'external'
  } catch {
    return 'external'
  }
}

interface Props {
  /** Destino si no hay historial (p. ej. ventana nueva de Electron o enlace del correo). */
  fallbackHref?: string
}

/**
 * Volver a la pantalla anterior. Electron no muestra botón "atrás" del
 * navegador, así que cada pantalla de ingreso lo ofrece arriba a la izquierda.
 */
export const AuthBackButton = ({ fallbackHref = '/login' }: Props) => {
  const router = useRouter()
  const pathname = usePathname()
  const cameFromFlow = useRef(false)

  // La navegación cliente de Next no actualiza document.referrer:
  // se recuerda la pantalla previa del flujo para saber si "atrás" sigue dentro.
  // Se guarda con hora: tras salir a otro sitio (p. ej. el correo) la marca vieja
  // no debe llevar "atrás" fuera de la app.
  useEffect(() => {
    try {
      const previous = readLastPath()
      cameFromFlow.current = Boolean(previous && previous.path !== pathname && Date.now() - previous.at < FLOW_MAX_AGE_MS)
      sessionStorage.setItem(LAST_KEY, JSON.stringify({ path: pathname, at: Date.now() }))
    } catch {
      cameFromFlow.current = false
    }
  }, [pathname])

  const goBack = () => {
    const referrer = referrerOrigin()
    const inFlow = cameFromFlow.current && referrer !== 'external'
    if (window.history.length > 1 && (inFlow || referrer === 'same')) {
      router.back()
      return
    }
    router.push(fallbackHref)
  }

  return (
    <button aria-label='Volver' title='Volver' className={styles.back} type='button' onClick={goBack}>
      <Icon color={getGlobalStyle('--color-icons-black')} icon='IconArrowLeft' size={24} />
    </button>
  )
}
