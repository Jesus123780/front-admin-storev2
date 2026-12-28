'use client'

import { Icon, ImageQRCode } from 'pkg-components'
import React from 'react'

import styles from './order-code-display.module.css'

export interface CodeDisplayProps {
  pCodeRef?: string | null
  /** Abierta al montar. Por defecto plegada, igual que «Devoluciones e inventario». */
  defaultOpen?: boolean
}

export const CodeDisplay: React.FC<CodeDisplayProps> = React.memo(({ pCodeRef, defaultOpen = false }) => {
  const headingId = React.useId()
  const bodyId = React.useId()
  const code = pCodeRef?.trim() ?? ''
  const [open, setOpen] = React.useState(defaultOpen)
  // El QR se genera al abrir por primera vez y se conserva para animar el cierre.
  const [mounted, setMounted] = React.useState(defaultOpen)
  React.useEffect(() => { if (open) {setMounted(true)} }, [open])

  return (
    <section className={styles.container} aria-labelledby={headingId} data-open={open}>
      <button
        type="button"
        className={styles.header}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => { setOpen(current => !current) }}
      >
        <span className={styles.icon} aria-hidden="true"><Icon icon="IconQrCode" size={16} color="currentColor" /></span>
        <span className={styles.headingBody}>
          <span id={headingId} className={styles.title}>Código QR de la orden</span>
          <span className={styles.subtitle}>Identifica esta orden fácilmente.</span>
        </span>
        <span className={styles.meta}>
          {code && <span className={styles.metaCode}>{code}</span>}
          <span className={styles.chevron} data-open={open} aria-hidden="true"><Icon icon="IconArrowBottom" size={12} color="currentColor" /></span>
        </span>
      </button>

      <div id={bodyId} className={styles.collapse} data-open={open} inert={!open} aria-hidden={!open}>
        <div className={styles.collapseInner}>
          <div className={styles.body}>
            {code ? (
              mounted && (
                <>
                  <div className={styles.qr} role="img" aria-label={`Código QR de la orden ${code}`}>
                    <ImageQRCode size={128} value={code} />
                  </div>
                  <span className={styles.code}>{code}</span>
                </>
              )
            ) : (
              <p className={styles.empty}>Esta orden todavía no tiene un código disponible.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  )
})
CodeDisplay.displayName = 'CodeDisplay'
