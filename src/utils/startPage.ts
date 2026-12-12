/**
 * Página de inicio personal. La preferencia vive en el backend (GraphQL, con el token en
 * memoria del cliente), así que el servidor de Next no puede leerla. Se espeja en una cookie
 * no sensible que el middleware usa para redirigir en el servidor, sin parpadeo del dashboard.
 * Sin imports: lo usa el middleware (edge) y el cliente.
 */
export const START_PAGE_COOKIE = 'pos_start_page'
/** Cookie de sesión del navegador: la redirección se aplica una sola vez por sesión. */
export const START_PAGE_DONE_COOKIE = 'pos_start_done'

export const DASHBOARD_PAGE = '/dashboard'
/** `/products` no tiene página (solo `/products/[slug]`): el catálogo con punto de venta es este. */
export const PRODUCTS_START_PAGE = '/products/products?all=true'

export const START_PAGES: readonly string[] = [
  DASHBOARD_PAGE,
  '/sales',
  '/orders',
  PRODUCTS_START_PAGE
]

/** Migra valores guardados antes de que existiera la ruta correcta. */
export const normalizeStartPage = (value: string): string =>
  value === '/products' ? PRODUCTS_START_PAGE : value

/** Solo rutas internas conocidas: la cookie no puede usarse como redirección abierta. */
export const isKnownStartPage = (value: string | null | undefined): value is string =>
  typeof value === 'string' && START_PAGES.includes(value)

/** Lee el valor de la cookie (codificado con encodeURIComponent) y lo valida. */
export const startPageFromCookie = (raw: string | null | undefined): string | null => {
  if (!raw) {return null}
  try {
    const value = normalizeStartPage(decodeURIComponent(raw))
    return isKnownStartPage(value) ? value : null
  } catch {
    return null
  }
}
