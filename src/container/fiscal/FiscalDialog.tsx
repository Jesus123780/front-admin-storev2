'use client'

import {
 AlertInfo, AwesomeModal, getGlobalStyle 
} from 'pkg-components'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { useModalLayer } from '../orders/create/modalLayers'
import styles from './fiscal.module.css'

interface FiscalDialogProps {
  show: boolean
  title: string
  /** Sin texto de confirmación el diálogo es solo de lectura. */
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
  confirmDisabled?: boolean
  /** Rechazo del servidor: se muestra dentro del diálogo, junto a lo que hay que corregir. */
  error?: string | null
  wide?: boolean
  onClose: () => void
  onConfirm?: () => void
  onBeforeClose?: () => boolean
  /** Capa del diálogo; por defecto, encima de cualquier otro modal abierto. */
  zIndex?: string
  children: ReactNode
}

/**
 * Diálogo de las pantallas fiscales. Va en <body>: el detalle de la venta y otras páginas usan `container`, que
 * atraparía el `position: fixed` del modal.
 */
export const FiscalDialog = ({
  show, title, confirmLabel, cancelLabel = 'Cancelar', busy = false, confirmDisabled = false, error = null, wide = false, onClose, onConfirm, onBeforeClose, zIndex, children
}: FiscalDialogProps) => {
  // La caja y el cierre de venta usan capas propias, más altas que --z-index-high: sin turno quedaría detrás.
  const layer = useModalLayer(show)
  if (typeof document === 'undefined') {return null}
  return createPortal(
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm={Boolean(confirmLabel)}
      cancel={confirmLabel ? cancelLabel : 'Cerrar'}
      confirm={busy ? 'Procesando…' : confirmLabel}
      confirmDisabled={confirmDisabled || busy}
      customHeight='auto'
      footer
      header
      hideOnConfirm={false}
      onBeforeClose={onBeforeClose}
      onCancel={onClose}
      onConfirm={onConfirm}
      onHide={onClose}
      padding={0}
      preventClose={busy}
      question={false}
      show={show}
      size={wide ? styles.dialogWide : styles.dialog}
      title={title}
      zIndex={zIndex ?? layer ?? getGlobalStyle('--z-index-high')}
    >
      <div aria-busy={busy} className={styles.dialogBody}>
        {children}
        {error && <AlertInfo message={error} role='alert' size='sm' type='error' />}
      </div>
    </AwesomeModal>,
    document.body
  )
}
