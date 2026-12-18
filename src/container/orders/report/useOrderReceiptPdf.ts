'use client'

import { useApolloClient } from '@apollo/client'
import { useStore } from 'npm-pkg-hook'
import {
 useCallback, useRef, useState 
} from 'react'

import { useStoreSettings } from '../../../hooks/useAppSettings'
import { loadOrderReportInput } from './load-order-report'
import { buildOrderReport } from './report-model'

/**
 * Descarga el PDF con el detalle COMPLETO de la venta: datos, cliente, productos, desglose financiero, impuestos,
 * domicilio, pagos (quién cobró), devoluciones, historial financiero, cambios de estado, contabilidad y notas.
 * Cada fuente se consulta por separado: si una falla o no hay permiso, el PDF se genera igual y la sección lo indica.
 * Lanza un Error con mensaje legible solo si la venta misma no se puede consultar.
 * Siempre consulta la venta actual (nunca una copia en caché con un estado financiero viejo).
 * Lo usan el detalle de la orden y el tablero/lista de órdenes: un solo PDF en toda la app.
 * @param pCodeRef Venta por defecto; `download(code)` permite elegir otra (tablero).
 * `download` resuelve `true` al guardar el PDF y `false` si otra descarga seguía en curso (no se generó nada).
 */
export const useOrderReceiptPdf = (pCodeRef?: string | null) => {
  const apollo = useApolloClient()
  const [dataStore] = useStore()
  const { settings } = useStoreSettings()
  const [downloading, setDownloading] = useState(false)
  const lock = useRef(false)

  const download = useCallback(async (code?: string | null): Promise<boolean> => {
    if (lock.current) { return false }
    const reference = (code ?? pCodeRef)?.trim()
    if (!reference || !dataStore?.idStore) { throw new Error('La orden aún no está lista para descargar.') }
    lock.current = true
    setDownloading(true)
    try {
      const input = await loadOrderReportInput(apollo, {
        reference,
        idStore: dataStore.idStore,
        texts: { header: settings.receiptHeader, footer: settings.receiptFooter }
      })
      const { downloadOrderReport } = await import('./OrderReportPdf')
      await downloadOrderReport(buildOrderReport(input))
      return true
    } finally {
      lock.current = false
      setDownloading(false)
    }
  }, [apollo, dataStore?.idStore, pCodeRef, settings.receiptFooter, settings.receiptHeader])

  return { download, downloading }
}
