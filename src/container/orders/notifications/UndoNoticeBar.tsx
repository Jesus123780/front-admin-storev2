'use client'

import { Icon } from 'pkg-components'
import { useEffect, useState } from 'react'

import { useChannelFix } from './ChannelNotice'
import { UNDO_TEXT } from './model'
import styles from './styles.module.css'
import { type UndoableNotice, useOrderNoticesContext } from './useOrderNotices'
import { usePendingNotice } from './usePendingNotice'

const MAX_VISIBLE = 2

/** Tras mover pedidos: informa qué pasará con cada aviso y permite evitarlo o enviarlo sin esperar. No bloquea ni pide confirmar. */
export function UndoNoticeBar () {
  const { undoables } = useOrderNoticesContext()
  const hidden = undoables.length - MAX_VISIBLE

  // La región existe siempre: un lector de pantalla solo anuncia lo que entra en una ya presente.
  return (
    <div className={styles.undoStack} role="status" aria-atomic="false">
      {hidden > 0 && <p className={styles.undoMore}>{hidden === 1 ? 'Y 1 aviso más' : `Y ${hidden} avisos más`}. Puedes gestionarlos en el detalle del pedido.</p>}
      {undoables.slice(-MAX_VISIBLE).map(item => <UndoItem key={item.notice.id} {...item} />)}
    </div>
  )
}

function UndoItem ({ notice, until }: UndoableNotice) {
  const { channel, dismissUndoable } = useOrderNoticesContext()
  const { saving, skip, sendNow } = usePendingNotice()
  const fix = useChannelFix(channel)
  const [seconds, setSeconds] = useState(() => secondsTo(until))
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(secondsTo(until)), 1000)

    return () => window.clearInterval(timer)
  }, [until])
  const waiting = channel !== null && channel !== 'CONNECTED'
  const decide = (action: typeof skip) => { void action(notice).then(answered => { if (answered) { dismissUndoable(notice.id) } }) }

  return (
    <div className={styles.undo} data-waiting={waiting}>
      <span className={styles.undoIcon} aria-hidden="true"><Icon icon="IconWhatsApp" size={18} color="currentColor" /></span>
      <div className={styles.undoText}>
        <strong>{UNDO_TEXT[channel ?? 'UNKNOWN']}</strong>
        <span>{notice.pCodeRef} · {notice.stageName}</span>
        {fix}
      </div>
      {!waiting && <span className={styles.undoTime} aria-hidden="true">{seconds} s</span>}
      <div className={styles.undoActions}>
        {/* Sin la certeza de que WhatsApp está conectado, adelantarlo no lo enviaría. */}
        {channel === 'CONNECTED' && sendNow && <button type="button" className={styles.undoAction} data-primary aria-label={`Enviar ahora: ${notice.pCodeRef}`} disabled={saving} onClick={() => decide(sendNow)}>Enviar ahora</button>}
        {/* Siempre en el extremo: quien lo pulsa por costumbre no envía lo que quería evitar. */}
        <button type="button" className={styles.undoAction} aria-label={`No avisar: ${notice.pCodeRef}`} disabled={saving} onClick={() => decide(skip)}>No avisar</button>
      </div>
    </div>
  )
}

const secondsTo = (until: number): number => Math.max(1, Math.ceil((until - Date.now()) / 1000))
