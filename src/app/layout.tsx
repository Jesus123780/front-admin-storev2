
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
import { VISUAL_PREFERENCES_BOOT_SCRIPT } from '@/utils/preferences/userPreferences'
import { isWithoutLayout } from '@/utils/routes/layoutlessRoutes'

import Auth from '../../apollo/Auth'
import ApolloClientProvider from './providers/ApolloProvider'
import QueryProvider from './providers/QueryProvider'

// Public routes do not render the admin shell or need its component styles.
const MemoLayout = dynamic(
  () => import('@/container/Layout').then(module => module.MemoLayout),
  { loading: () => <Loader /> }
)

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  const [isMounted, setIsMounted] = useState(false)
  const [bootFinished, setBootFinished] = useState(false)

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
      <Script
        id='google-tag-manager'
        strategy='afterInteractive'
        dangerouslySetInnerHTML={{
          __html: `
            (function(w,d,s,l,i){
              w[l]=w[l]||[];
              w[l].push({
                'gtm.start':new Date().getTime(),
                event:'gtm.js'
              });
              var f=d.getElementsByTagName(s)[0],
              j=d.createElement(s),
              dl=l!='dataLayer'?'&l='+l:'';
              j.async=true;
              j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
              f.parentNode.insertBefore(j,f);
            })(window,document,'script','dataLayer','GTM-59SFH7N');
          `
        }}
      />

      <head>
        {/* Runtime endpoints (OS-assigned ports) before any app code runs. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script id='pos-runtime-config' src='/api/runtime/config.js' />
        {/* Applies the cached text size/density before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: VISUAL_PREFERENCES_BOOT_SCRIPT }} id='visual-preferences-boot' />
      </head>
      <body>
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
                      {isWithoutLayout(pathname)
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
