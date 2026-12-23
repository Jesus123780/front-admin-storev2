/**
 * Enlace de producto que codifican los QR de la tienda:
 * `/dashboard/{tienda}/{idStore}?food={pId}` (ver product/list y product/update).
 */
export interface ProductLink {
  storeId: string
  productId: string
}

/** Identificadores opacos: solo caracteres seguros y longitud acotada (entrada no confiable). */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

/**
 * Extrae el producto de un QR de la tienda. El origen (host, puerto, http/https) se ignora a
 * propósito: el mismo comercio se abre por IP local, localhost o dominio. Nunca navega ni
 * ejecuta nada: solo lee la ruta y el parámetro `food`.
 *
 * @param text - Contenido del QR tal como se leyó.
 * @returns El comercio y el producto, o null si no es un enlace de producto.
 */
export const parseProductLink = (text: string): ProductLink | null => {
  const value = typeof text === 'string' ? text.trim() : ''
  if (value.length === 0 || value.length > 512 || !/^(https?:\/\/|\/dashboard\/)/i.test(value)) { return null }
  let url: URL
  try {
    url = new URL(value, 'http://local.invalid')
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') { return null }
  const segments = url.pathname.split('/').filter(Boolean)
  if (segments.length !== 3 || segments[0] !== 'dashboard') { return null }
  const productId = url.searchParams.get('food') ?? ''
  let storeId = ''
  try {
    storeId = decodeURIComponent(segments[2])
  } catch {
    return null
  }
  if (!SAFE_ID.test(storeId) || !SAFE_ID.test(productId)) { return null }
  return { storeId, productId }
}

/** True cuando el texto es una dirección web (para no consultarla como código de barras). */
export const looksLikeUrl = (text: string): boolean => /^https?:\/\//i.test(typeof text === 'string' ? text.trim() : '')
