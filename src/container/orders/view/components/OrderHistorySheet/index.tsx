'use client'

import { Icon, LateralModal } from 'pkg-components'
import {
  type PointerEvent, useEffect, useRef, useState
} from 'react'

import { useModalLayer } from '../../../create/modalLayers'
import { StatusHistory } from '../ViewOrder/refund-view/StatusHistory'
import styles from './styles.module.css'

/** Arrastre hacia abajo que cierra el panel. */
const CLOSE_DISTANCE_PX = 96
/** El ancho del detalle (ModalOrder); centrado sobre él. En línea: las reglas del panel tienen la misma especificidad. */
const WIDTH = 'min(100vw, 640px)'

interface OrderHistorySheetProps {
  code: string
  open: boolean
  onClose: () => void
}

/** Movimientos del pedido en el tablero: sube desde abajo sobre el detalle y se cierra arrastrándolo. */
export function OrderHistorySheet ({ code, open, onClose }: OrderHistorySheetProps) {
  const [drag, setDrag] = useState(0)
  const startY = useRef<number | null>(null)
  // Conserva su capa durante la salida: sin ella bajaría detrás del detalle antes de terminar.
  const current = useModalLayer(open)
  const lastLayer = useRef(current)
  if (current !== undefined) { lastLayer.current = current }
  const layer = lastLayer.current
  useEffect(() => { if (open) { startY.current = null; setDrag(0) } }, [open])

  const grab = (event: PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button')) { return }
    startY.current = event.clientY
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    if (startY.current !== null) { setDrag(Math.max(0, event.clientY - startY.current)) }
  }
  const release = (event: PointerEvent<HTMLElement>) => {
    if (startY.current === null) { return }
    const distance = event.clientY - startY.current
    startY.current = null
    // Al cerrar conserva la posición: la salida sigue desde donde se soltó.
    if (event.type === 'pointerup' && distance >= CLOSE_DISTANCE_PX) { onClose() } else { setDrag(0) }
  }

  return (
    <LateralModal
      open={open}
      direction="bottom"
      handleClose={onClose}
      ariaLabel="Historial de movimientos"
      className={styles.sheet}
      duration={280}
      overlayZIndex={layer?.toString()}
      style={{ height: 'auto', width: WIDTH, left: `calc(100vw - ${WIDTH} / 2)`, zIndex: layer, ...(drag > 0 ? { translate: `0 ${drag}px` } : {}) }}
    >
      <header className={styles.header} onPointerDown={grab} onPointerMove={move} onPointerUp={release} onPointerCancel={release}>
        <div className={styles.heading}>
          <h2>Historial de movimientos</h2>
          <p>Pedido {code}</p>
        </div>
        <CloseButton onClose={onClose} />
      </header>
      <div className={styles.body}><StatusHistory key={code} saleReference={code} collapsible={false} /></div>
    </LateralModal>
  )
}

/** Recibe el foco al abrirse el panel y lo devuelve a quien lo abrió. */
function CloseButton ({ onClose }: { onClose: () => void }) {
  const button = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    button.current?.focus({ preventScroll: true })

    return () => { previous?.focus?.({ preventScroll: true }) }
  }, [])

  return (
    <button ref={button} type="button" className={styles.close} aria-label="Cerrar historial" onClick={onClose}>
      <Icon icon="IconClose" size={18} color="currentColor" />
    </button>
  )
}
