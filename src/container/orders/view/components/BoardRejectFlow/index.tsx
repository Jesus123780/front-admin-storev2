'use client'

import { useRouter } from 'next/navigation'
import { useSaleCancellationActions } from 'npm-pkg-hook'
import {
 AwesomeModal, Button, Text
} from 'pkg-components'
import React, {
 useContext, useRef, useState
} from 'react'

import { Context } from '@/context/Context'
import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import styles from './styles.module.css'

/** Which authorized flow the backend asked for when a card was dropped on RECHAZADA. */
export type RejectFlow = { kind: 'PAID' | 'UNPAID'; saleReference: string } | null

interface Props {
  flow: RejectFlow
  onClose: () => void
  /** Called after an unpaid order was rejected (refresh the board). */
  onRejected: () => void
}

/**
 * Dropping a card on RECHAZADA never changes money by itself:
 *  - a collected sale goes to the cancellation screen (refund, cash session, inventory);
 *  - an order without collection is rejected here with a reason (unpaid cancellation).
 */
export function BoardRejectFlow ({ flow, onClose, onRejected }: Props) {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const [reason, setReason] = useState('')
  const key = useRef<string | null>(null)
  const { cancelUnpaid, busy } = useSaleCancellationActions({ sendNotification })

  if (!flow) {return null}
  const close = () => { setReason(''); key.current = null; onClose() }

  const rejectUnpaid = async () => {
    if (!reason.trim() || busy) {return}
    // Same key on retry: a lost response never rejects twice.
    key.current = key.current ?? newIdempotencyKey()
    try {
      await cancelUnpaid({ saleReference: flow.saleReference, reason: reason.trim(), idempotencyKey: key.current })
      close()
      onRejected()
    } catch {
      // The hook already notified; the dialog stays open to retry with the same key.
    }
  }

  return (
    <AwesomeModal
      btnCancel={false}
      btnConfirm={false}
      footer={false}
      header
      onHide={busy ? undefined : close}
      preventClose={busy}
      show
      height='auto'
      customHeight='auto'
      size='small'
      title={flow.kind === 'PAID' ? 'Rechazar una venta cobrada' : 'Rechazar pedido sin cobro'}
    >
      <div className={styles.body}>
        {flow.kind === 'PAID'
          ? (
            <>
              <Text as='p'>
                La venta <strong>{flow.saleReference}</strong> ya fue cobrada. Para rechazarla hay que cancelarla y devolver el dinero al cliente.
              </Text>
              <Text as='p' className={styles.muted}>
                En la cancelación eliges la caja, qué pasa con el inventario y el motivo. Al terminar, la venta pasa a la columna DEVUELTAS y deja de contar como venta.
              </Text>
              <div className={styles.actions}>
                <Button onClick={close} type='button'>Mantener la venta</Button>
                <Button
                  onClick={() => { const ref = flow.saleReference; close(); router.push(`/finance/cancellations?sale=${encodeURIComponent(ref)}`) }}
                  primary
                  type='button'
                >
                  Cancelar y reembolsar
                </Button>
              </div>
            </>
          )
          : (
            <>
              <Text as='p'>
                El pedido <strong>{flow.saleReference}</strong> no tiene cobro. Se registrará como cancelado sin movimiento de dinero.
              </Text>
              <label className={styles.field} htmlFor='board-reject-reason'>Motivo del rechazo</label>
              <textarea
                className={styles.textarea}
                disabled={busy}
                id='board-reject-reason'
                maxLength={970}
                onChange={event => setReason(event.target.value)}
                placeholder='Por ejemplo: el cliente no llegó'
                rows={3}
                value={reason}
              />
              <div className={styles.actions}>
                <Button disabled={busy} onClick={close} type='button'>Volver</Button>
                <Button disabled={!reason.trim() || busy} loading={busy} onClick={() => { void rejectUnpaid() }} primary type='button'>
                  Rechazar pedido
                </Button>
              </div>
            </>
          )}
      </div>
    </AwesomeModal>
  )
}
