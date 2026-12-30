'use client'

import { gql, useQuery } from '@apollo/client'
import dynamic from 'next/dynamic'
import React, {
 useCallback, useEffect, useRef, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { walletPaymentsEnabled } from '../../../utils/walletFeature'

const PaymentCheckModal = dynamic(() => import('./PaymentCheckModal').then(module => module.PaymentCheckModal))

/** Solo si el comercio cobra con QR. */
export const WALLET_AVAILABILITY = gql`query WalletPaymentAvailability { walletPaymentSetup { enabled manual { active } } }`

/** Separación mínima entre consultas al volver a la ventana. */
export const RECHECK_MS = 30_000

interface Availability { walletPaymentSetup: { enabled: boolean, manual: { active: boolean } | null } }

export interface PaymentCheck {
  /** Abre la verificación; sin ella el comercio no cobra con QR o el usuario no puede consultarlo. */
  open?: () => void
  /** Vuelve a mirar si el comercio cobra con QR. */
  recheck: () => void
  /** Ventana de verificación, o null si está cerrada. */
  modal: React.ReactElement | null
}

/** Verificación de cobros con QR para el botón flotante y para la barra del punto de venta en teléfonos. */
export const usePaymentCheck = (): PaymentCheck => {
  const { canOperation } = useAccess()
  const allowed = walletPaymentsEnabled() && canOperation('walletPendingCheckouts', 'QUERY') && canOperation('refreshWalletCheckout')
  // Sin caché: es un objeto sin id y pisaría la configuración completa que leen la caja y Finanzas.
  const { data, previousData, refetch } = useQuery<Availability>(WALLET_AVAILABILITY, { skip: !allowed, fetchPolicy: 'no-cache', errorPolicy: 'ignore' })
  // Una consulta fallida no retira la opción que ya se ofrecía.
  const setup = (data ?? previousData)?.walletPaymentSetup
  const [checking, setChecking] = useState(false)
  const checkedAt = useRef(Date.now())
  const recheck = useCallback(() => {
    if (!allowed || document.visibilityState === 'hidden' || Date.now() - checkedAt.current < RECHECK_MS) { return }
    checkedAt.current = Date.now()
    refetch().catch(() => undefined)
  }, [allowed, refetch])

  // La cuenta se activa o se retira desde Finanzas, a veces en otro equipo.
  useEffect(() => {
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [recheck])
  const open = useCallback(() => { setChecking(true) }, [])

  return {
    open: allowed && (setup?.enabled || setup?.manual?.active) ? open : undefined,
    recheck,
    modal: checking && allowed ? <PaymentCheckModal onHide={() => { setChecking(false) }} /> : null
  }
}
