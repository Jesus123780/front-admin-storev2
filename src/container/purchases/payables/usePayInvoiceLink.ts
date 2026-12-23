import { type SupplierPayable, useSupplierPayables } from 'npm-pkg-hook'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

const INVOICE_PARAM = 'payInvoice'
const SUPPLIER_PARAM = 'payTo'

/** Enlace que abre el pago de una factura concreta en Cuentas por pagar. */
export const payInvoiceHref = (invoice: { id: string, thirdPartyId: string }): string =>
  `/purchases/payables?${new URLSearchParams({ [INVOICE_PARAM]: invoice.id, [SUPPLIER_PARAM]: invoice.thirdPartyId }).toString()}`

/** Quita la intención de pago de la dirección: recargar o volver atrás no debe abrir el pago otra vez. */
const clearIntent = () => {
  const next = new URLSearchParams(window.location.search)
  next.delete(INVOICE_PARAM)
  next.delete(SUPPLIER_PARAM)
  const search = next.toString()
  window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : ''))
}

/**
 * Atiende una sola vez el enlace «Pagar» de una factura: confirma el proveedor y su cartera antes de abrir el pago.
 * @param options
 * @param options.enabled Permisos listos y el usuario puede pagar; sin permiso el enlace solo muestra la pantalla.
 * @param options.onPay Abre el pago con el proveedor y la factura.
 * @param options.onUnavailable No se pudo abrir; recibe el motivo.
 */
export const usePayInvoiceLink = ({ enabled, onPay, onUnavailable }: {
  enabled: boolean
  onPay: (supplier: SupplierPayable, invoiceId: string) => void
  onUnavailable: (reason: string) => void
}): void => {
  const params = useSearchParams()
  const invoiceId = params.get(INVOICE_PARAM)?.trim() || null
  const supplierId = params.get(SUPPLIER_PARAM)?.trim() || null
  const active = enabled && invoiceId !== null && supplierId !== null
  const { refetch } = useSupplierPayables({ thirdPartyId: supplierId, limit: 1, skip: !active })
  const latest = useRef({ onPay, onUnavailable, refetch })
  latest.current = { onPay, onUnavailable, refetch }

  // Decide con la respuesta del servidor: el `loading: false` del hook puede ser caché con la red en vuelo.
  // Si la intención cambia o se sale de la pantalla antes de que llegue, se ignora.
  useEffect(() => {
    if (!active) {return}
    let ignore = false
    const fail = (reason: string) => latest.current.onUnavailable(`No se pudo consultar el saldo del proveedor: ${reason}`)
    latest.current.refetch().then(result => {
      if (ignore) {return}
      clearIntent()
      const answer = result?.data?.supplierPayables as { success: boolean, message?: string | null, items?: SupplierPayable[] | null } | null | undefined
      if (!answer?.success) { fail(answer?.message ?? result?.error?.message ?? 'el servidor no respondió'); return }
      const supplier = answer.items?.find(row => row.thirdPartyId === supplierId)
      if (supplier) {latest.current.onPay(supplier, invoiceId)}
      else {latest.current.onUnavailable('El proveedor de esta factura ya no tiene saldo pendiente.')}
    }, (error: unknown) => {
      if (ignore) {return}
      clearIntent()
      fail(error instanceof Error ? error.message : 'el servidor no respondió')
    })
    return () => { ignore = true }
  }, [active, invoiceId, supplierId])
}
