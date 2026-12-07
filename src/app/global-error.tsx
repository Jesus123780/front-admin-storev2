'use client'

// Último recurso: se muestra cuando falla el layout raíz o sus proveedores,
// donde ya no existe ningún ErrorBoundary de la aplicación. Debe traer su propio <html>.
import 'pkg-components/globals'

import { AppErrorFallback } from 'pkg-components'
import { useEffect } from 'react'

export default function GlobalError ({
  error,
  reset
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error('[GlobalError]', error)
  }, [error])

  return (
    <html lang='es'>
      <body>
        <AppErrorFallback
          error={error}
          fullScreen
          reset={reset}
          title='La aplicación tuvo un problema'
          description='Ocurrió un error inesperado. Puedes reintentar; si se repite, recarga la página.'
        />
      </body>
    </html>
  )
}
