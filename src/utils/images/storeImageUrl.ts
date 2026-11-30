/**
 * Turns a stored image filename into the URL of the endpoint that serves it.
 * Returns undefined for empty / placeholder values.
 */
export const storeImageUrl = (filename?: string | null): string | undefined => {
  const normalized = String(filename ?? '').trim()
  if (!normalized || normalized === 'null' || normalized === 'undefined') {return undefined}
  return `/api/images/${encodeURIComponent(normalized)}`
}
