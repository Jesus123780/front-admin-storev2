import { useCallback, useState } from 'react'

export type ScanMode = 'barcode' | 'qr'

/**
 * Visibilidad y modo del escáner con cámara.
 * @param initialScan escáner pedido antes de montar la venta: se abre al montar
 * @returns estado del escáner y cómo abrir cada modo
 */
export const useScannerModal = (initialScan: ScanMode | null) => {
  const [showScanner, setShowScanner] = useState(initialScan !== null)
  const [scannerMode, setScannerMode] = useState<ScanMode>(initialScan ?? 'barcode')
  const openBarcodeScanner = useCallback(() => { setScannerMode('barcode'); setShowScanner(true) }, [])
  const openQrScanner = useCallback(() => { setScannerMode('qr'); setShowScanner(true) }, [])

  return { showScanner, setShowScanner, scannerMode, openBarcodeScanner, openQrScanner }
}
