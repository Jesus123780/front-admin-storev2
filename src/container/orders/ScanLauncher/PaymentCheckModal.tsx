'use client'

import {
 useCashPOS, useStore, useWalletAdmin 
} from 'npm-pkg-hook'
import { AlertInfo, AwesomeModal } from 'pkg-components'
import React from 'react'

import { useAccess } from '../../../context/AccessContext'
import { CheckoutCard, type CheckoutCardActions } from '../../finance/qr-payments/CheckoutCard'
import { useModalLayer } from '../create/modalLayers'
import styles from './PaymentCheckModal.module.css'
import { useCheckNotice } from './useCheckNotice'

const Checkouts = ({ idStore }: { idStore: string }) => {
  const { canOperation } = useAccess()
  const admin = useWalletAdmin({ canAudit: false })
  const { session, access } = useCashPOS(idStore)
  const { result, track } = useCheckNotice(admin.pending, admin.pendingError !== '')
  const sessionId = session?.status === 'OPEN' && session.openedBy === access?.actorId ? session.id : null
  // Un cobro confirmado sale de la lista: sin este aviso el cajero no sabría qué pasó.
  const actions: CheckoutCardActions = {
    ...admin,
    refresh: id => track(admin.refresh(id)),
    release: (id, reason) => track(admin.release(id, reason)),
    retrySettlement: (id, cashSessionId) => track(admin.retrySettlement(id, cashSessionId)),
    reverse: (attemptId, phone) => track(admin.reverse(attemptId, phone)),
    confirmManual: (id, payment, cashSessionId) => track(admin.confirmManual(id, payment, cashSessionId))
  }

  return (
    <div aria-busy={admin.loading} className={styles.body}>
      <p className={styles.help}>Cobros con QR de la caja sin terminar o con un pago por revisar. Antes de entregar la compra, consulta a Nequi; si es el QR fijo, revisa el ingreso en la cuenta del comercio.</p>
      <div aria-live='polite'>{result && <AlertInfo message={result.message} title={result.title} type={result.type} />}</div>
      {admin.setupError && <AlertInfo message={admin.setupError} title='No se pudo consultar la configuración de cobros con QR' type='error' />}
      {admin.pendingError && <AlertInfo message={admin.pendingError} title='No se pudieron consultar los cobros' type='error' />}
      {!admin.pendingError && admin.pending.length === 0 && (
        <p className={styles.empty} role='status'>{admin.loading ? 'Consultando…' : 'Si acabas de iniciar un cobro, espera unos segundos. Si no aparece aquí, comprueba la venta en Ventas antes de entregar la compra.'}</p>
      )}
      {admin.pending.map(checkout => (
        <CheckoutCard actions={actions} canApprove={canOperation('requestWalletReversal')} checkout={checkout} key={checkout.id} sessionId={sessionId} setup={admin.setup} />
      ))}
    </div>
  )
}

/** Verificación de cobros con QR desde el botón flotante, sin salir de la pantalla. */
export const PaymentCheckModal = ({ onHide }: { onHide: () => void }): React.ReactElement => {
  const [store] = useStore()
  const zIndex = useModalLayer(true)

  return (
    <AwesomeModal btnConfirm={false} customHeight='auto' footer={false} header onCancel={() => false} onHide={onHide} padding={0} question={false} show size={styles.modal} title='Verificar pagos con QR' zIndex={zIndex}>
      {store?.idStore ? <Checkouts idStore={store.idStore} key={store.idStore} /> : <p className={styles.empty}>Selecciona un comercio.</p>}
    </AwesomeModal>
  )
}
