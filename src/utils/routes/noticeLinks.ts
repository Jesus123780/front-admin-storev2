import type { MessageLink } from 'pkg-components'

import { type RouteRule, ruleForPath } from '../access/routePermissions'

const id = (value: string) => encodeURIComponent(value.trim())

/**
 * Enlaces de los avisos (`sendNotification({ link })`): a dónde se va después de guardar algo o a resolver lo que falta.
 * El texto que ya está en la descripción se vuelve enlace; si no está, se agrega al final.
 */
export const noticeLink = {
  product: (pId: string, text = 'Ver producto'): MessageLink => ({ text, href: `/products/edit?pId=${id(pId)}` }),
  /** El producto en el listado: para avisos que se muestran desde su propia edición. */
  productInCatalog: (pId: string): MessageLink => ({ text: 'Ver en productos', href: `/products/view?all=true&search=${id(pId)}` }),
  disabledProduct: (pId: string): MessageLink => ({ text: 'Ver producto desactivado', href: `/products/disabled?search=${id(pId)}` }),
  sale: (reference: string): MessageLink => ({ text: 'Ver venta', href: `/orders/${id(reference)}` }),
  payables: (supplierId?: string | null): MessageLink => ({ text: 'Ver cuentas por pagar', href: `/purchases/payables${supplierId ? `?supplier=${id(supplierId)}` : ''}` }),
  registerInvoice: (supplierId: string, receiptId: string): MessageLink => ({ text: 'Registrar factura', href: `/purchases/invoices?supplier=${id(supplierId)}&receipt=${id(receiptId)}` }),
  invoices: { text: 'Ver facturas', href: '/purchases/invoices' },
  purchaseOrders: { text: 'Ver órdenes de compra', href: '/purchases/orders' },
  activeClients: { text: 'Ver clientes', href: '/clients/active' },
  inactiveClients: { text: 'Ver clientes inactivos', href: '/clients/inactive' },
  categories: { text: 'Ver categorías', href: '/categories' },
  disabledCategories: { text: 'Ver categorías desactivadas', href: '/categories/disabled' },
  printers: { text: 'Revisar impresoras', href: '/configuration/printers' },
  whatsapp: { text: 'Revisar WhatsApp', href: '/whatsapp' }
} as const

/** Los avisos de venta de useSales traen la referencia en `saleReference`: el hook no conoce las rutas del panel. */
export const withSaleLink = <T extends object>({ saleReference, ...notice }: T & { saleReference?: string | null }) =>
  saleReference ? { ...notice, link: noticeLink.sale(saleReference) } : notice

type CanOpen = (views: string[], action: NonNullable<RouteRule['action']>) => boolean

let canOpen: CanOpen | null = null

/** Los avisos se pintan fuera del proveedor de permisos: este publica aquí cómo consultarlos (null: aún no se sabe). */
export const publishLinkAccess = (next: CanOpen | null): void => { canOpen = next }

/**
 * El enlace, o null si no sirve a quien lo ve: no tiene acceso a esa pantalla o ya está en ella.
 * Sin permisos cargados se deja: la pantalla de destino vuelve a comprobarlos.
 */
export function usableLink (link: MessageLink | null | undefined, here: string): MessageLink | null {
  if (!link) {return null}
  if (!link.href.startsWith('/')) {return link}
  if (link.href === here) {return null}
  const rule = ruleForPath(link.href.split(/[?#]/)[0])

  return !rule || !canOpen || canOpen(rule.views, rule.action ?? 'read') ? link : null
}

/**
 * Al salir por el enlace de un aviso, «atrás» no debe reabrir el formulario que lo mostró: se quitan de la
 * dirección actual los parámetros que abren el modal de producto y, si se va a una venta ya registrada, el del
 * punto de venta (con una venta en curso se conserva, para volver a ella).
 */
export function forgetFinishedModal (href: string): void {
  const url = new URL(window.location.href)
  // Al crear un producto, `food` es el borrador en curso, no un modal: sin él no se podría retomar.
  if (url.pathname !== '/products/create') {
    url.searchParams.delete('product')
    url.searchParams.delete('food')
  }
  if (href.startsWith('/orders/')) {
    url.searchParams.delete('saleOpen')
    if (url.searchParams.get('sale') === 'true') {url.searchParams.delete('sale')}
  }
  // Con el estado de la entrada, Next no vuelve a pintar la pantalla que se está dejando.
  if (url.href !== window.location.href) {window.history.replaceState(window.history.state, '', url)}
}
