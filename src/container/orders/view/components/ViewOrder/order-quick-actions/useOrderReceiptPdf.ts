'use client'

import { useApolloClient } from '@apollo/client'
import { useStore } from 'npm-pkg-hook'
import {
 useCallback, useRef, useState 
} from 'react'

import { useStoreSettings } from '../../../../../../hooks/useAppSettings'
import { loadOrderReportInput } from '../../../../report/load-order-report'
import { buildOrderReport } from '../../../../report/report-model'

/**
 * Descarga el PDF con el detalle COMPLETO de la venta: datos, cliente, productos, desglose financiero, impuestos,
 * domicilio, pagos (quién cobró), devoluciones, historial financiero, cambios de estado, contabilidad y notas.
 * Cada fuente se consulta por separado: si una falla o no hay permiso, el PDF se genera igual y la sección lo indica.
 * Lanza un Error con mensaje legible solo si la venta misma no se puede consultar.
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
      const input = await loadOrderReportInput(apollo, {
        reference: pCodeRef,
        idStore: dataStore.idStore,
        texts: { header: settings.receiptHeader, footer: settings.receiptFooter }
      })
      const { downloadOrderReport } = await import('../../../../report/OrderReportPdf')
      await downloadOrderReport(buildOrderReport(input))
    } finally {
      lock.current = false
      setDownloading(false)
    }
  }, [apollo, dataStore?.idStore, pCodeRef, settings.receiptFooter, settings.receiptHeader])

  return { download, downloading }
}
