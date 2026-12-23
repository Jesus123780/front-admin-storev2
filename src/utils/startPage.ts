/**
 * Página de inicio personal. La preferencia vive solo en la base de datos (configuración de
 * usuario en el backend): el middleware la consulta en el servidor al aterrizar tras el
 * ingreso y redirige sin pintar antes el dashboard. No se guarda copia en el navegador.
 * Sin imports: lo usa el middleware (edge) y el cliente.
 */
/** Copia de la preferencia que versiones anteriores dejaban en el navegador: solo se borra. */
export const LEGACY_START_PAGE_COOKIE = 'pos_start_page'
/** Marca (cookie de sesión del navegador, sin la preferencia): la redirección se aplica una vez por ingreso. */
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

/** Solo rutas internas conocidas: el valor guardado no puede usarse como redirección abierta. */
export const isKnownStartPage = (value: string | null | undefined): value is string =>
  typeof value === 'string' && START_PAGES.includes(value)

/** Valida el valor guardado en la base de datos (puede ser antiguo o no ser texto). */
export const startPageFromValue = (raw: unknown): string | null => {
  if (typeof raw !== 'string') {return null}
  const value = normalizeStartPage(raw)
  return isKnownStartPage(value) ? value : null
}
