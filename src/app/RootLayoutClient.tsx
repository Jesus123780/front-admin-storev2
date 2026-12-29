
'use client'

// Estilos globales del design system: se cargan una sola vez aquí.
import 'pkg-components/globals'
import './user-preferences.css'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import Script from 'next/script'
import { ErrorBoundary } from 'pkg-components'
import { useEffect, useState } from 'react'

import { AppToasts } from '@/components/AppToasts'
import { ElectronUpdateModal } from '@/components/ElectronUpdateModal'
import { LoadingProvider } from '@/components/Loader/Context/Context'
import { Loader } from '@/components/Loader/index'
import Context from '@/context/Context'
import { gtmBootScript, gtmContainerId } from '@/utils/analytics/gtm'
import { watchKeyboard } from '@/utils/keyboard/keyboardViewport'
import { VISUAL_PREFERENCES_BOOT_SCRIPT } from '@/utils/preferences/userPreferences'
import { hidesAdminLayout } from '@/utils/routes/layoutlessRoutes'
import { recoverBlockedSessionCookies } from '@/utils/session/blockedCookies'
import { releaseSecureSessionCookies } from '@/utils/session/sessionCookies'
import { NEUTRAL_STORAGE_KEYS_SCRIPT } from '@/utils/storage/neutralStorageKeys'

import Auth from '../../apollo/Auth'
import ApolloClientProvider from './providers/ApolloProvider'
import QueryProvider from './providers/QueryProvider'

// Public routes do not render the admin shell or need its component styles.
// Opcional y fijado al compilar: el POS local no lo define y no contacta a Google Tag Manager.
const GTM_CONTAINER_ID = gtmContainerId(process.env.NEXT_PUBLIC_GTM_ID)

const MemoLayout = dynamic(
  () => import('@/container/Layout').then(module => module.MemoLayout),
  { loading: () => <Loader /> }
)

export function RootLayoutClient({
  children
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  // Touch screens: the field being typed in stays visible above the touch keyboard.
  useEffect(() => watchKeyboard(), [])

  const [isMounted, setIsMounted] = useState(false)
  const [bootFinished, setBootFinished] = useState(false)

  // Host served over both http and https (development HTTPS gateway): cookies an earlier
  // visit left `secure` are rewritten so the http links to this host can store a session.
  useEffect(() => { releaseSecureSessionCookies() }, [])
  // The reverse case, on http: cookies left `secure` by an https visit make the app bounce
  // between /dashboard and /login. One trip through the https address releases them.
  const [cookiesBlocked, setCookiesBlocked] = useState(false)
  useEffect(() => {
    void recoverBlockedSessionCookies().then((outcome) => { setCookiesBlocked(outcome === 'blocked') })
  }, [])

  useEffect(() => {
    setIsMounted(true)

    // Da tiempo a que aparezca el contenido
    // antes de retirar la pantalla inicial.
    const timer = window.setTimeout(() => {
      setBootFinished(true)
    }, 300)

    return () => window.clearTimeout(timer)
  }, [])

  return (
    // Light until the app theme is resolved: no dark flash on public pages.
    <html data-theme='light' lang='es' style={{ colorScheme: 'light' }} suppressHydrationWarning>
      {GTM_CONTAINER_ID && (
        <Script
          dangerouslySetInnerHTML={{ __html: gtmBootScript(GTM_CONTAINER_ID) }}
          id='google-tag-manager'
          strategy='afterInteractive'
        />
      )}

      <head>
        {/* Installable as an app from Chrome (Android): see app/manifest.ts. */}
        <link href='/manifest.webmanifest' rel='manifest' />
        {/* Runtime endpoints (OS-assigned ports) before any app code runs. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script id='pos-runtime-config' src='/api/runtime/config.js' />
        {/* Keeps what earlier versions stored under the previous key prefix. */}
        <script dangerouslySetInnerHTML={{ __html: NEUTRAL_STORAGE_KEYS_SCRIPT }} id='neutral-storage-keys' />
        {/* Applies the cached text size/density before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: VISUAL_PREFERENCES_BOOT_SCRIPT }} id='visual-preferences-boot' />
      </head>
      <body>
        {cookiesBlocked && (
          <div
            role='alert'
            style={{ position: 'sticky', top: 0, zIndex: 100000, padding: '12px 16px', background: '#7a1d1d', color: '#fff', fontSize: 14, lineHeight: 1.4 }}
          >
            Este navegador guardó una sesión anterior por conexión segura y no deja iniciar sesión por esta dirección.
            Borra los datos de este sitio en el navegador (o abre una vez la dirección https del sistema) y vuelve a intentarlo.
          </div>
        )}
        <LoadingProvider>
          <ElectronUpdateModal />
          <QueryProvider>
            <div id='portal' />

            {isMounted && (
              <Context>
                <AppToasts />
                <ApolloClientProvider>
                  <Auth>
                    {/* Fallo del armazón (menú, venta, modales globales): pantalla completa de recuperación. */}
                    <ErrorBoundary fullScreen resetKeys={[pathname]}>
                      {hidesAdminLayout(pathname)
                        ? children
                        : (
                          <MemoLayout>
                            {/* Fallo de una pantalla: el menú sigue disponible para salir de ella. */}
                            <ErrorBoundary resetKeys={[pathname]}>
                              {children}
                            </ErrorBoundary>
                          </MemoLayout>
                        )
                      }
                    </ErrorBoundary>
                  </Auth>
                </ApolloClientProvider>
              </Context>
            )}
          </QueryProvider>
        </LoadingProvider>

        {/* Pantalla inicial durante hidratación */}
        <Loader
          label='Iniciando'
          exiting={bootFinished}
        />
      </body>
    </html>
  )
}
