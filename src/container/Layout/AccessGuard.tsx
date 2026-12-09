'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
 getGlobalStyle, Icon, Text 
} from 'pkg-components'
import { type ReactNode, useEffect } from 'react'

import { useAccess } from '../../context/AccessContext'
import { useUserPreferences } from '../../hooks/useAppSettings'
import { ruleForPath } from '../../utils/access/routePermissions'
import {
  isKnownStartPage,
  START_PAGE_COOKIE,
  START_PAGE_DONE_COOKIE
} from '../../utils/startPage'
import styles from './AccessGuard.module.css'
import { useOpenInDesktop } from './useOpenInDesktop'

export const START_PAGE_FLAG = 'venty:start-page-applied'

const hasCookie = (name: string): boolean =>
  document.cookie.split('; ').some(entry => entry.startsWith(`${name}=`))

interface MenuModule {
  mPath?: string | null
  subModules?: Array<{ smPath?: string | null }> | null
}

/**
 * Blocks screens whose permission view is not readable in the active store.
 * The side menu is already filtered by the backend; this covers direct URLs.
 */
export const AccessGuard = ({
  children,
  modules
}: {
  children: ReactNode
  modules: unknown[]
}) => {
  const pathname = usePathname()
  const router = useRouter()
  const { canAny, ready, loading } = useAccess()
  const rule = ruleForPath(pathname)
  const allowed = !rule || loading || !ready || canAny(rule.views, rule.action ?? 'read')

  const first = (modules as MenuModule[]).find(module => module?.mPath)
  const firstPath = first?.subModules?.find(sub => sub?.smPath)?.smPath ?? first?.mPath ?? null
  const target = firstPath ? `/${firstPath.replace(/^\/+/, '')}` : null

  const { settings: preferences, loading: preferencesLoading } = useUserPreferences()
  useOpenInDesktop()
  const startPage = preferences.startPage
  const startRule = ruleForPath(startPage)
  const startAllowed = ready && !loading && (!startRule || canAny(startRule.views, startRule.action ?? 'read'))

  // Mirrors the preference into a cookie so the middleware can redirect on the server
  // (next sessions): the Next server cannot read the per-user setting itself.
  useEffect(() => {
    if (preferencesLoading || !isKnownStartPage(startPage)) {return}
    document.cookie = `${START_PAGE_COOKIE}=${encodeURIComponent(startPage)}; path=/; max-age=31536000; samesite=lax`
  }, [preferencesLoading, startPage])

  // Personal start page, client fallback (first session on a device, before the cookie
  // exists): applied once per browser session on the post-login landing, so the user can
  // still open the dashboard afterwards. The middleware handles every later session.
  useEffect(() => {
    if (pathname !== '/dashboard' || preferencesLoading || !startAllowed) {return}
    if (!startPage.startsWith('/') || startPage === '/dashboard') {return}
    try {
      if (window.sessionStorage.getItem(START_PAGE_FLAG) || hasCookie(START_PAGE_DONE_COOKIE)) {return}
      window.sessionStorage.setItem(START_PAGE_FLAG, '1')
      document.cookie = `${START_PAGE_DONE_COOKIE}=1; path=/; samesite=lax`
    } catch {
      return
    }
    router.replace(startPage)
  }, [pathname, preferencesLoading, router, startAllowed, startPage])

  // The post-login landing (/dashboard) jumps to the first allowed section.
  useEffect(() => {
    if (!allowed && pathname === '/dashboard' && target && target !== '/dashboard') {
      router.replace(target)
    }
  }, [allowed, pathname, router, target])

  if (allowed) {
    const readOnly = Boolean(rule?.writeAction) && ready && !loading && !canAny(rule!.views, rule!.writeAction)

    if (!readOnly) {return <>{children}</>}

    return (
      <>
        <div className={styles.readonly_notice} role='status'>
          <Icon color={getGlobalStyle('--color-icons-warning')} icon='IconInfo' size={18} />
          <span>Solo lectura: tu rol puede consultar esta sección, pero no modificarla.</span>
        </div>
        {/* Native controls inside a disabled fieldset cannot be used. */}
        <fieldset className={styles.readonly} disabled>
          {children}
        </fieldset>
      </>
    )
  }

  return (
    <section className={styles.denied} role='alert'>
      <div className={styles.icon} aria-hidden='true'>
        <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconShield' size={32} />
      </div>

      <Text as='h2' font='bold' size='xl'>
        No tienes acceso a esta sección
      </Text>

      <p className={styles.muted}>
        Tu rol en este comercio no incluye este módulo. Si lo necesitas,
        solicita el permiso al administrador.
      </p>

      {target && (
        <Link className={styles.link} href={target ?? '/'}>
          Ir a una sección disponible
        </Link>
      )}
    </section>
  )
}
