export type AuthCallbackStatus = 'success' | 'cancelled' | 'failed'

const COPY: Record<AuthCallbackStatus, { title: string, detail: string }> = {
  success: { title: 'Listo, ya iniciaste sesión', detail: 'Vuelve a la aplicación: se abrirá sola. Puedes cerrar esta pestaña.' },
  cancelled: { title: 'Inicio de sesión cancelado', detail: 'Vuelve a la aplicación para intentarlo de nuevo. Puedes cerrar esta pestaña.' },
  failed: { title: 'No se pudo iniciar sesión', detail: 'Vuelve a la aplicación para intentarlo de nuevo. Puedes cerrar esta pestaña.' }
}

/**
 * Page shown in the system browser after the central login. Static: no data from the
 * request is echoed. The close attempt only works where the browser allows it, so the text
 * always tells the person what to do.
 */
export const authCallbackPage = (status: AuthCallbackStatus): string => {
  const { title, detail } = COPY[status]
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f6f6f6;color:#1a1a1a}
main{max-width:26rem;padding:2rem;text-align:center}
h1{margin:0 0 .5rem;font-size:1.25rem}
p{margin:0;color:#555;line-height:1.5}
</style></head><body><main role="status"><h1>${title}</h1><p>${detail}</p></main>
<script>setTimeout(function(){try{window.close()}catch(e){}},1200)</script></body></html>`
}
