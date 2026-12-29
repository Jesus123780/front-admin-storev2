'use client'

import { ImageQRCode } from 'pkg-components'
import { useEffect, useState } from 'react'

import { formatMinor } from '../finance/refunds/refundMoney'
import { type CustomerDisplay as DisplayState, readCustomerDisplay, watchCustomerDisplay } from './channel'
import styles from './CustomerDisplay.module.css'

const PAID_MS = 8000

/** Segunda pantalla: solo muestra lo que publica la caja de este equipo. No consulta ni decide nada. */
export default function CustomerDisplay () {
  const [state, setState] = useState<DisplayState | null>(null)

  useEffect(() => {
    // Un «pagado» de antes de abrir esta ventana ya no dice nada.
    const initial = readCustomerDisplay()
    setState(initial?.kind === 'pay' ? initial : null)

    return watchCustomerDisplay(() => { setState(readCustomerDisplay()) })
  }, [])
  useEffect(() => {
    if (state?.kind !== 'paid') {return undefined}
    const timer = setTimeout(() => { setState(null) }, PAID_MS)

    return () => { clearTimeout(timer) }
  }, [state])

  return (
    <main aria-live='polite' className={styles.screen}>
      {state === null && <p className={styles.title}>Bienvenido</p>}
      {state?.kind === 'paid' && <>
        <p className={styles.title}>Pago recibido</p>
        <p className={styles.amount}>{formatMinor(state.amountMinor)}</p>
        <p className={styles.text}>Gracias por tu compra</p>
      </>}
      {state?.kind === 'pay' && <>
        <h1 className={styles.title}>Paga con Nequi</h1>
        <p className={styles.amount}>{formatMinor(state.amountMinor)}</p>
        <div className={styles.qr}><ImageQRCode level='M' marginSize={2} size={360} value={state.qrValue} /></div>
        <p className={styles.text}>{state.typeAmount ? `Escanea el código, escribe ${formatMinor(state.amountMinor)} y revisa a quién le pagas.` : 'Escanea el código y revisa el valor antes de pagar.'}</p>
        {(state.payee ?? state.phone ?? state.businessKey) !== null && <p className={styles.payee}>{[state.payee, state.phone && `Nequi ${state.phone}`, state.businessKey && `Llave ${state.businessKey}`].filter(Boolean).join(' · ')}</p>}
      </>}
    </main>
  )
}
