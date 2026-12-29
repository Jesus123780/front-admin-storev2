'use client'

import { FloatingScanButtons } from 'pkg-components'
import React from 'react'

import styles from './ScanLauncher.module.css'
import type { PaymentCheck } from './usePaymentCheck'

interface ScanLauncherProps {
  payments: PaymentCheck
  onOpenBarcodeModal: () => void
  onOpenQRModal: () => void
  /** El usuario se acerca al botón: sirve para adelantar la descarga de lo que abre. */
  onIntent?: () => void
}

/** Botón flotante de escaneo; donde se cobra con QR también abre la verificación de pagos. */
export const ScanLauncher = ({ payments, onOpenBarcodeModal, onOpenQRModal, onIntent }: ScanLauncherProps): React.ReactElement => {
  const handleIntent = () => { payments.recheck(); onIntent?.() }

  return (
    <div className={styles.intent} onFocusCapture={handleIntent} onPointerOver={handleIntent}>
      <FloatingScanButtons onOpenBarcodeModal={onOpenBarcodeModal} onOpenPayments={payments.open} onOpenQRModal={onOpenQRModal} />
    </div>
  )
}
