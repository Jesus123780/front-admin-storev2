import {
  useGoodsReceiptsSummary, usePurchaseOrderSummary, useSupplierInvoiceSummary
} from 'npm-pkg-hook'
import {
  useEffect, useMemo, useRef
} from 'react'

/** Pendientes de compras que se muestran como contadores del menú lateral. */
export interface PurchaseAttention {
  /** Órdenes en borrador: esperan revisión y aprobación. */
  ordersToApprove: number
  /** Órdenes aprobadas o recibidas parcialmente: falta recibir mercancía. */
  ordersToReceive: number
  /** Recepciones registradas con unidades sin facturar. */
  receiptsToInvoice: number
  /** Facturas con saldo vencido. */
  invoicesOverdue: number
  /** Facturas con saldo que vence en los próximos días. */
  invoicesDueSoon: number
}

const RECEIPTS_PENDING_INVOICE = { pendingInvoice: true }

/**
 * Reutiliza los resúmenes de cada pantalla sin cargar filas para los contadores del menú.
 * Se refresca al entrar o moverse dentro de /purchases, donde
 * se aprueban órdenes, se reciben y se registran facturas.
 * @param options.skip true sin permiso de leer compras: no consulta nada.
 * @param options.pathname ruta actual, para refrescar al navegar dentro de compras.
 * @returns Conteos (0 mientras carga: no pinta badge), o null sin permiso.
 */
export const usePurchaseAttention = ({ skip, pathname }: { skip: boolean, pathname: string }): PurchaseAttention | null => {
  const orders = usePurchaseOrderSummary({ skip })
  const receipts = useGoodsReceiptsSummary(RECEIPTS_PENDING_INVOICE, skip)
  const invoices = useSupplierInvoiceSummary({ skip })

  const refetchers = useRef<Array<() => unknown>>([])
  refetchers.current = [orders.refetch, receipts.refetch, invoices.refetch]
  const inPurchases = pathname.startsWith('/purchases')
  const mounted = useRef(false)
  useEffect(() => {
    // El montaje ya consulta; solo se refresca en las navegaciones posteriores.
    if (!mounted.current) { mounted.current = true; return }
    if (skip || !inPurchases) {return}
    // Errores de red al refrescar no deben romper el layout: el contador conserva el último valor.
    refetchers.current.forEach(refetch => { void Promise.resolve(refetch()).catch(() => undefined) })
  }, [skip, inPurchases, pathname])

  return useMemo(() => {
    if (skip) {return null}
    return {
      ordersToApprove: orders.summary?.draft ?? 0,
      ordersToReceive: (orders.summary?.approved ?? 0) + (orders.summary?.partiallyReceived ?? 0),
      receiptsToInvoice: receipts.summary?.posted ?? 0,
      invoicesOverdue: invoices.summary?.overdueCount ?? 0,
      invoicesDueSoon: invoices.summary?.dueSoonCount ?? 0
    }
  }, [skip, orders.summary, receipts.summary, invoices.summary])
}
