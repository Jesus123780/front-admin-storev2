'use client'

import {
 canCancelWhatsappLink, isWhatsappSessionInProgress, useStore, useWhatsappSenders, useWhatsappSessionActions, type WhatsappSender
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, ImageQRCode, Loading, StatusTag
} from 'pkg-components'
import {
 useContext, useEffect, useRef, useState
} from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import { errorMessage, sessionStatusView } from './labels'
import styles from './styles.module.css'

export type SenderScope = 'USER' | 'STORE'

interface Props {
  value: SenderScope | null
  onChange: (scope: SenderScope | null) => void
  disabled?: boolean
  /** Aviso cuando el servicio de WhatsApp no responde (por defecto, el de invitaciones). */
  unavailableMessage?: string
}

type SessionAction = { kind: 'link' | 'reconnect' | 'retry', label: string } | null

/**
 * Which action fits the real backend state: link (no credentials or revoked),
 * reconnect (credentials kept, stopped), retry now (automatic recovery
 * waiting) or none (the session is already moving towards ready).
 * Older services without `phase` keep the historical behavior.
 */
const actionFor = (session: WhatsappSender | null): SessionAction => {
  if (!session) {return { kind: 'link', label: 'Vincular WhatsApp' }}
  if (session.ready || session.status === 'unavailable') {return null}
  if (session.reauthRequired) {return { kind: 'reconnect', label: 'Vincular WhatsApp' }}
  if (session.phase === 'reconnecting') {return { kind: 'retry', label: 'Reintentar ahora' }}
  if (isWhatsappSessionInProgress(session)) {return null}
  if (session.phase && session.linked === false) {return { kind: 'reconnect', label: 'Vincular WhatsApp' }}
  return { kind: 'reconnect', label: 'Reconectar' }
}

/** Phases in which the linking panel stays open (no jump while the QR is replaced or accepted). */
const PANEL_PHASES = new Set(['queued', 'starting', 'qr_required', 'authenticated'])

/**
 * Lets the user choose the WhatsApp sender for an invitation:
 * "Mi WhatsApp" (own session) or "WhatsApp del comercio" (requires
 * whatsapp:read to use and whatsapp:update to link). Only ready sessions
 * can be selected; the QR is shown only to whoever can manage the session.
 * Status follows the store's realtime channel (polling only as fallback).
 */
export const WhatsappSenderPicker = ({
  value,
  onChange,
  disabled = false,
  unavailableMessage = 'El servicio de WhatsApp no está disponible en este momento. Envía la invitación por correo o inténtalo más tarde.'
}: Props) => {
  const { can } = useAccess()
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }
  const [activeStore] = useStore()
  const [linking, setLinking] = useState<SenderScope | null>(null)
  const [confirmUnlink, setConfirmUnlink] = useState<SenderScope | null>(null)
  const [plainQr, setPlainQr] = useState(false)
  const [waiting, setWaiting] = useState(false)
  // Scope whose current attempt was seen in progress: a terminal phase only ends it after that.
  const attemptRunning = useRef<SenderScope | null>(null)
  // Scope being cancelled by this person: its end is expected, not an expired QR.
  const cancelRequested = useRef<SenderScope | null>(null)
  // Bumped when start() confirms the attempt, so the closing effect re-evaluates the fresh phase.
  const [attemptConfirmed, setAttemptConfirmed] = useState(0)

  const { mine, store, loading, refetch } = useWhatsappSenders({
    storeId: activeStore?.idStore ?? null,
    pollIntervalMs: linking || waiting ? 3000 : 0
  })
  const actions = useWhatsappSessionActions()

  const canUseStore = can('whatsapp', 'read')
  const canManageStore = can('whatsapp', 'update')

  useEffect(() => {
    setWaiting(isWhatsappSessionInProgress(mine) || isWhatsappSessionInProgress(store))
  }, [mine, store])

  // A session can already be waiting for a scan when the picker opens.
  useEffect(() => {
    if (linking) {return}
    if (mine?.qr && mine.canManage && !mine.ready) {setLinking('USER')}
    else if (canManageStore && store?.qr && store.canManage && !store.ready) {setLinking('STORE')}
  }, [linking, mine, store, canManageStore])

  // The panel closes only on ready (authenticated still syncs) or when the attempt ended.
  // The phase left by the previous attempt (stopped, error…) does not end the new one:
  // it closes only after a transition from an in-progress phase to a terminal one.
  useEffect(() => {
    const target = linking === 'USER' ? mine : linking === 'STORE' ? store : null
    if (attemptRunning.current !== linking) {attemptRunning.current = null}
    if (!linking || !target) {return}
    if (isWhatsappSessionInProgress(target)) {attemptRunning.current = linking}
    if (target.ready) {
      setLinking(null)
      onChange(linking)
      sendNotification({
        title: 'WhatsApp conectado',
        description: `${linking === 'USER' ? 'Tu WhatsApp' : 'El WhatsApp del comercio'} ya está listo para enviar mensajes.`,
        backgroundColor: 'success'
      })
      return
    }
    if (attemptRunning.current === linking && (target.phase === 'stopped' || target.phase === 'error' || target.phase === 'reauth_required')) {
      attemptRunning.current = null
      setLinking(null)
      if (cancelRequested.current === linking) {return}
      sendNotification({
        title: 'WhatsApp',
        description: target.phase === 'stopped' ? 'El código QR venció sin escanearse. Genera uno nuevo cuando estés listo.' : sessionStatusView(target).hint ?? 'No se pudo vincular.',
        backgroundColor: 'warning'
      })
    }
  }, [linking, mine, store, onChange, sendNotification, attemptConfirmed])

  // Preselect the first connected sender (personal first) to save a click.
  useEffect(() => {
    if (value || disabled) {return}
    if (mine?.ready) {onChange('USER')}
    else if (canUseStore && store?.ready) {onChange('STORE')}
  }, [value, disabled, mine?.ready, store?.ready, canUseStore, onChange])

  // A selected sender that stops being ready is deselected.
  useEffect(() => {
    const selected = value === 'USER' ? mine : value === 'STORE' ? store : null
    if (value && selected && !selected.ready) {onChange(null)}
  }, [mine, store, value, onChange])

  const start = async (scope: SenderScope, session: WhatsappSender | null, action: NonNullable<SessionAction>) => {
    try {
      setLinking(scope)
      if (session) {
        await actions.reconnect(session.id)
      } else {
        await actions.link(scope)
      }
      const fresh = await refetch()
      // Data fetched after the mutation already belongs to this attempt: a terminal phase
      // from here on ends it (a launch can fail before any in-progress phase is observed).
      attemptRunning.current = scope
      setAttemptConfirmed(count => count + 1)
      const current = fresh?.data?.whatsappSenders?.find((sender: WhatsappSender) => sender.scope === scope) ?? null
      // Announce the reconnection only while it is really in progress (a launch that
      // already failed is reported once by the closing effect).
      if (action.kind !== 'link' && session?.linked && isWhatsappSessionInProgress(current)) {
        sendNotification({ title: 'WhatsApp', description: 'Reconectando con las credenciales guardadas; no necesitas escanear.', backgroundColor: 'warning' })
      }
    } catch (error) {
      setLinking(null)
      sendNotification({ title: 'WhatsApp', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const cancelLink = async (session: WhatsappSender) => {
    cancelRequested.current = session.scope
    try {
      const result = await actions.cancel(session.id)
      // Already cancelled: a failed read must not say otherwise.
      try { await refetch() } catch { /* The next update brings the state. */ }
      // The phone accepted the code just before: it stays linked and the panel goes on.
      if (result?.notice) {
        sendNotification({ title: 'WhatsApp', description: result.notice, backgroundColor: 'warning' })
      } else {
        setLinking(null)
      }
    } catch (error) {
      sendNotification({ title: 'No se pudo cancelar', description: errorMessage(error), backgroundColor: 'error' })
    } finally {
      cancelRequested.current = null
    }
  }

  const unlink = async (session: WhatsappSender) => {
    setConfirmUnlink(null)
    try {
      const result = await actions.disconnect(session.id)
      if (value === session.scope) {onChange(null)}
      await refetch()
      sendNotification({
        title: 'WhatsApp desvinculado',
        description: result?.notice ?? `${session.scope === 'USER' ? 'Tu WhatsApp' : 'El WhatsApp del comercio'} se desvinculó de este equipo.`,
        backgroundColor: result?.notice ? 'warning' : 'success'
      })
    } catch (error) {
      sendNotification({ title: 'WhatsApp', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const renderPanel = (session: WhatsappSender) => {
    if (session.qr) {
      return (
        <>
          <div className={styles.qr_frame} aria-label='Código QR para vincular WhatsApp' role='img'>
            <ImageQRCode
              withImage={!plainQr}
              excavateImage={false}
              imageSize={30}
              innerImg='/whatsapp-qr.svg'
              level={plainQr ? 'Q' : 'H'}
              marginSize={4}
              size={224}
              value={session.qr}
            />
          </div>
          <div className={styles.qr_steps}>
            <span className={styles.sender_title}>Vincula tu WhatsApp</span>
            <ol>
              <li>Abre WhatsApp en tu teléfono.</li>
              <li>Ve a <strong>Dispositivos vinculados</strong>.</li>
              <li>Toca <strong>Vincular un dispositivo</strong> y escanea este código.</li>
            </ol>
            <span className={styles.muted}>El código se renueva solo; esta ventana se actualiza al conectar.</span>
            <button className={styles.qr_toggle} type='button' onClick={() => setPlainQr(current => !current)}>
              {plainQr ? 'Mostrar QR con ícono' : 'Mostrar QR sin ícono'}
            </button>
          </div>
        </>
      )
    }
    // Same footprint as the QR: no layout jump between "preparing", "QR" and "syncing".
    return (
      <>
        <div className={[styles.qr_frame, styles.qr_placeholder].join(' ')} aria-hidden='true'>
          <Loading />
        </div>
        <div className={styles.qr_steps}>
          <span className={styles.sender_title}>{sessionStatusView(session).label}</span>
          <span className={styles.muted}>{sessionStatusView(session).hint ?? 'Preparando el código QR…'}</span>
        </div>
      </>
    )
  }

  const renderOption = (scope: SenderScope, title: string, session: WhatsappSender | null, canLink: boolean, hint: string) => {
    const ready = Boolean(session?.ready)
    const selected = value === scope && ready
    const view = sessionStatusView(session)
    const action = canLink ? actionFor(session) : null
    const showPanel = Boolean(session?.canManage && !ready && (session.qr || (linking === scope && PANEL_PHASES.has(session.phase ?? ''))))
    const detail = session?.phone ? `+${session.phone}` : hint

    return (
      <div
        className={[styles.sender_option, selected ? styles.sender_selected : ''].filter(Boolean).join(' ')}
        key={scope}
      >
        <button
          aria-pressed={selected}
          className={styles.sender_select}
          disabled={disabled || !ready}
          type='button'
          onClick={() => onChange(scope)}
        >
          <span
            aria-hidden='true'
            className={[styles.radio, selected ? styles.radio_checked : ''].filter(Boolean).join(' ')}
          />
          <span className={styles.sender_text}>
            <span className={styles.sender_title}>{title}</span>
            <span className={styles.muted}>{!ready && view.hint && !showPanel ? view.hint : detail}</span>
          </span>
        </button>

        <div className={styles.sender_meta} aria-live='polite'>
          <StatusTag label={view.label} size='sm' tone={view.tone} />

          {action && (
            <Button
              disabled={disabled || actions.loading}
              type='button'
              onClick={() => { void start(scope, session, action) }}
            >
              {action.label}
            </Button>
          )}

          {canLink && session && canCancelWhatsappLink(session) && (
            <Button
              disabled={actions.cancelling}
              loading={actions.cancelling}
              type='button'
              onClick={() => { void cancelLink(session) }}
            >
              Cancelar
            </Button>
          )}

          {canLink && session && ready && confirmUnlink !== scope && (
            <Button
              disabled={disabled || actions.loading}
              styles={{ backgroundColor: 'transparent', border: 'none', padding: 'var(--spacing-xs) var(--spacing-sm)' }}
              type='button'
              onClick={() => setConfirmUnlink(scope)}
            >
              Desvincular
            </Button>
          )}
        </div>

        {session && confirmUnlink === scope && (
          <div className={styles.unlink_confirm} role='alertdialog' aria-label='Confirmar desvinculación'>
            <span>
              Se eliminará la vinculación de <strong>{session.phone ? `+${session.phone}` : title}</strong> en este equipo.
              Para volver a usarlo tendrás que escanear un nuevo código QR.
            </span>
            <div className={styles.unlink_actions}>
              <Button type='button' disabled={actions.loading} onClick={() => setConfirmUnlink(null)}>Cancelar</Button>
              <Button type='button' disabled={actions.loading} onClick={() => { void unlink(session) }}>Sí, desvincular</Button>
            </div>
          </div>
        )}

        {session && showPanel && (
          <div className={styles.qr_panel}>
            {renderPanel(session)}
          </div>
        )}
      </div>
    )
  }

  if (loading && !mine && !store) {
    return (
      <div className={styles.loading_row}>
        <Loading />
        <span className={styles.muted}>Consultando sesiones de WhatsApp…</span>
      </div>
    )
  }

  const serviceDown = [mine, store].filter(Boolean).length > 0 &&
    [mine, store].filter(Boolean).every(session => session?.status === 'unavailable')

  return (
    <div className={styles.sender_list} role='group' aria-label='Remitente de WhatsApp'>
      {serviceDown && (
        <AlertInfo
          message={unavailableMessage}
          type='warning'
        />
      )}
      {renderOption('USER', 'Mi WhatsApp', mine, true, 'Vincula tu número personal')}
      {canUseStore && renderOption(
        'STORE',
        'WhatsApp del comercio',
        store,
        canManageStore,
        canManageStore ? 'Vincula el número corporativo' : 'No vinculado: pídelo a un administrador'
      )}
    </div>
  )
}
