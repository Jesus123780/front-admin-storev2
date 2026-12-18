import { Icon, useRainbowBorder } from 'pkg-components'
import { useEffect, useState } from 'react'

import styles from '../SupplierForm.module.css'

export interface SavedBurst {
  /** Cambia en cada guardado confirmado: reproduce la animación una sola vez por operación. */
  seq: number
  name: string
}

const VISIBLE_MS = 2200

/**
 * Confirmación del alta: tarjeta flotante con check animado, borde arcoíris (variante success del sistema),
 * aurora y destellos. No captura el puntero ni el foco, y se anuncia por `role=status`. Con
 * `prefers-reduced-motion` el hook omite la animación y el CSS deja solo el fundido.
 */
export const SupplierSavedBurst = ({ burst }: { burst: SavedBurst | null }) => {
  const [visible, setVisible] = useState<SavedBurst | null>(null)

  useEffect(() => {
    if (!burst) {return}
    setVisible(burst)
    const timer = window.setTimeout(() => setVisible(null), VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [burst])

  const glow = useRainbowBorder({
    active: visible !== null,
    variant: 'success',
    trigger: visible?.seq ?? null,
    duration: 1200,
    radius: '14px',
    sparkles: true,
    sparkleCount: 5,
    sparkleIntensity: 'medium'
  })

  return (
    <div aria-live='polite' className={styles.burstHost} role='status'>
      {visible && (
        <div key={visible.seq} {...glow.props} className={`${glow.props.className} ${styles.burst}`.trim()}>
          <span aria-hidden='true' className={styles.burstAurora} />
          <span aria-hidden='true' className={styles.burstCheck}><Icon color='currentColor' icon='IconSuccess' size={22} /></span>
          <span className={styles.burstText}>
            <strong>Proveedor registrado</strong>
            <span>{visible.name}</span>
          </span>
        </div>
      )}
    </div>
  )
}
