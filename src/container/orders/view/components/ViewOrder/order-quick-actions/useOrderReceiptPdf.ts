'use client'

import { useApolloClient } from '@apollo/client'
import { useStore } from 'npm-pkg-hook'
import {
 useCallback, useRef, useState 
} from 'react'

import { useStoreSettings } from '../../../../../../hooks/useAppSettings'
import { GET_CONFIRMED_RECEIPT } from '../../../../create/receipt/queries'
import { createInvoiceSnapshot } from '../../../../create/sale-invoice-snapshot'

/**
 * Descarga el PDF de una venta confirmada con el mismo flujo que la pantalla
 * de venta generada: consulta el comprobante en el servidor y lo renderiza.
 * Lanza un Error con mensaje legible si no es posible.
 */
export const useOrderReceiptPdf = (pCodeRef: string) => {
  const apollo = useApolloClient()
  const [dataStore] = useStore()
  const { settings } = useStoreSettings()
  const [downloading, setDownloading] = useState(false)
  const lock = useRef(false)

  const download = useCallback(async (): Promise<void> => {
    if (lock.current) { return }
    if (!pCodeRef || !dataStore?.idStore) { throw new Error('La orden aún no está lista para descargar.') }
    lock.current = true
    setDownloading(true)
    try {
      const { data } = await apollo.query({
        query: GET_CONFIRMED_RECEIPT,
        variables: { pCodeRef },
        fetchPolicy: 'no-cache',
        context: { queryDeduplication: false }
      })
      const response = data?.getOneSalesStore
      if (!response?.success || !response.data) { throw new Error(response?.message || 'No se pudo consultar la venta.') }
      const invoice = createInvoiceSnapshot(response.data, pCodeRef, dataStore.idStore)
      const { downloadConfirmedReceipt } = await import('../../../../create/receipt/download-pdf')
      await downloadConfirmedReceipt(invoice, { header: settings.receiptHeader, footer: settings.receiptFooter })
    } finally {
      lock.current = false
      setDownloading(false)
    }
  }, [apollo, dataStore?.idStore, pCodeRef, settings.receiptFooter, settings.receiptHeader])

  return { download, downloading }
}
