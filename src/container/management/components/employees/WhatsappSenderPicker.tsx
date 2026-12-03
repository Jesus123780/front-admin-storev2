'use client'

import {
 useWhatsappSenders, useWhatsappSessionActions, type WhatsappSender 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, ImageQRCode, Loading, StatusTag
} from 'pkg-components'
import {
 useContext, useEffect, useState 
} from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import {
 errorMessage, SESSION_STATUS_LABEL, SESSION_STATUS_TONE 
} from './labels'
import styles from './styles.module.css'

export type SenderScope = 'USER' | 'STORE'

interface Props {
  value: SenderScope | null
  onChange: (scope: SenderScope | null) => void
  disabled?: boolean
  /** Aviso cuando el servicio de WhatsApp no responde (por defecto, el de invitaciones). */
  unavailableMessage?: string
}

/**
 * Lets the user choose the WhatsApp sender for an invitation:
 * "Mi WhatsApp" (own session) or "WhatsApp del comercio" (requires
 * whatsapp:read to use and whatsapp:update to link). Only ready sessions
 * can be selected; the QR is shown only to whoever can manage the session.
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
  const [linking, setLinking] = useState<SenderScope | null>(null)
  const [plainQr, setPlainQr] = useState(false)

  const { mine, store, loading, refetch } = useWhatsappSenders({ pollIntervalMs: linking ? 3000 : 0 })
  const actions = useWhatsappSessionActions()

  const canUseStore = can('whatsapp', 'read')
  const canManageStore = can('whatsapp', 'update')

  // A session can already be waiting for a scan when the picker opens.
  useEffect(() => {
    if (linking) {return}
    if (mine?.qr && mine.canManage && !mine.ready) {setLinking('USER')}
    else if (canManageStore && store?.qr && store.canManage && !store.ready) {setLinking('STORE')}
  }, [linking, mine, store, canManageStore])

  // Stop polling once the session being linked is ready.
  useEffect(() => {
    const target = linking === 'USER' ? mine : linking === 'STORE' ? store : null
    if (target?.ready) {
      setLinking(null)
      onChange(linking)
      sendNotification({
        title: 'WhatsApp conectado',
        description: `${linking === 'USER' ? 'Tu WhatsApp' : 'El WhatsApp del comercio'} ya está listo para enviar mensajes.`,
        backgroundColor: 'success'
      })
    }
  }, [linking, mine, store, onChange, sendNotification])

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

  const link = async (scope: SenderScope, session: WhatsappSender | null) => {
    try {
      setLinking(scope)
      if (session) {
        await actions.reconnect(session.id)
      } else {
        await actions.link(scope)
      }
      await refetch()
      sendNotification({
        title: 'WhatsApp',
        description: session ? 'Reconectando… si aparece un código QR, escanéalo desde tu celular.' : 'Escanea el código QR desde tu celular para vincular el WhatsApp.',
        backgroundColor: 'warning'
      })
    } catch (error) {
      setLinking(null)
      sendNotification({ title: 'WhatsApp', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const disconnect = async (session: WhatsappSender) => {
    try {
      await actions.disconnect(session.id)
      if (value === session.scope) {onChange(null)}
      await refetch()
      sendNotification({
        title: 'WhatsApp desconectado',
        description: `${session.scope === 'USER' ? 'Tu WhatsApp' : 'El WhatsApp del comercio'} se desconectó.`,
        backgroundColor: 'success'
      })
    } catch (error) {
      sendNotification({ title: 'WhatsApp', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const renderOption = (scope: SenderScope, title: string, session: WhatsappSender | null, canLink: boolean, hint: string) => {
    const ready = Boolean(session?.ready)
    const selected = value === scope && ready
    const status = session?.status ?? 'disconnected'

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
            <span className={styles.muted}>{session?.phone ? `+${session.phone}` : hint}</span>
          </span>
        </button>

        <div className={styles.sender_meta}>
          <StatusTag
            label={SESSION_STATUS_LABEL[status] ?? status}
            size='sm'
            tone={SESSION_STATUS_TONE[status] ?? 'expired'}
          />

          {canLink && !ready && status !== 'unavailable' && (
            <Button
              disabled={disabled || actions.loading}
              type='button'
              onClick={() => { void link(scope, session) }}
            >
              {status === 'qr_pending' ? 'Generar nuevo QR' : session ? 'Reconectar' : 'Vincular'}
            </Button>
          )}

          {canLink && session && ready && (
            <Button
              disabled={disabled || actions.loading}
              styles={{ backgroundColor: 'transparent', border: 'none', padding: 'var(--spacing-xs) var(--spacing-sm)' }}
              type='button'
              onClick={() => { void disconnect(session) }}
            >
              Desconectar
            </Button>
          )}
        </div>

        {session?.qr && session.canManage && !ready && (
          <div className={styles.qr_panel}>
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
              <button className={styles.qr_toggle} type='button' onClick={() => setPlainQr(value => !value)}>
                {plainQr ? 'Mostrar QR con ícono' : 'Mostrar QR sin ícono'}
              </button>
            </div>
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
