'use client'

import { usePushNotifications } from 'npm-pkg-hook'
import { ToggleSwitch } from 'pkg-components'
import React from 'react'

import {
 type DesktopNoticeKind, useDesktopNotices, type UseDesktopNoticesReturn 
} from '../../../hooks/useDesktopNotices'
import styles from './styles.module.css'

interface PushNotificationsApi {
  userConsent: NotificationPermission | undefined
  pushNotificationSupported: boolean
  isSubscribed: boolean
  loading: boolean
  error: Error | null
  onClickEnablePushNotifications: () => Promise<void>
  onClickShowLocalNotification: (notification?: { title?: string, description?: string }) => Promise<void>
}

type State = 'unsupported' | 'blocked' | 'active' | 'inactive'

const STATE_COPY: Record<State, { label: string, help: string }> = {
  unsupported: { label: 'No disponible', help: 'Este navegador no admite notificaciones. Usa Chrome, Edge o Firefox actualizados.' },
  blocked: { label: 'Bloqueadas', help: 'Las bloqueaste para este sitio. Actívalas desde el candado de la barra de direcciones y vuelve aquí.' },
  active: { label: 'Activadas', help: 'Este dispositivo quedó registrado para recibir avisos del navegador, aunque la pestaña esté en segundo plano.' },
  inactive: { label: 'Desactivadas', help: 'Activa los avisos para que este dispositivo pueda recibir alertas del navegador sin tener el panel a la vista.' }
}

const NOTICE_KINDS: ReadonlyArray<{ kind: DesktopNoticeKind, label: string, help: string }> = [
  { kind: 'sales', label: 'Ventas', help: 'Ventas registradas desde cualquier dispositivo, con la aplicación en segundo plano.' },
  { kind: 'refunds', label: 'Cancelaciones y devoluciones', help: 'Ventas canceladas, devoluciones y reembolsos por confirmar.' },
  { kind: 'cash', label: 'Diferencias de caja', help: 'Cierres con faltante o sobrante y cierres por aprobar.' },
  { kind: 'stock', label: 'Stock bajo', help: 'Productos agotados o por debajo de su mínimo. También debe estar activo «Avisar stock bajo» en la configuración general.' },
  { kind: 'payables', label: 'Facturas de compra', help: 'Facturas vencidas o por vencer.' },
  { kind: 'whatsapp', label: 'Mensajes de WhatsApp', help: 'Quién escribió, sin mostrar el texto, con la aplicación en segundo plano.' }
]

/** Escritorio: avisos nativos del sistema, sin permiso ni servicio push del navegador. */
function DesktopNotices ({ state, busy, error, setEnabled, setKind, sendTest }: UseDesktopNoticesReturn) {
  const enabled = state?.enabled ?? false
  const label = state === null ? 'Consultando' : !state.supported ? 'No disponible' : enabled ? 'Activados' : 'Desactivados'
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p>Recibe avisos del sistema sobre lo que pasa en tu comercio.</p>
      </header>

      <section aria-labelledby='device-title' className={styles.card}>
        <div className={styles.row}>
          <div>
            <h2 id='device-title'>Avisos en este equipo</h2>
            <p className={styles.help}>
              {state?.supported === false
                ? 'Este sistema no admite avisos.'
                : 'Al pulsar un aviso se abre la pantalla correspondiente.'}
            </p>
          </div>
          <span className={styles.badge} data-state={enabled ? 'active' : 'inactive'} role='status'>{label}</span>
          <ToggleSwitch
            ariaLabel='Avisos en este equipo'
            checked={enabled}
            disabled={busy || !state?.supported}
            id='desktop-notices'
            onChange={checked => { void setEnabled(checked) }}
          />
        </div>

        {error && <p className={styles.error} role='alert'>{error}</p>}

        {enabled && state && (
          <ul aria-label='Tipos de aviso' className={styles.kinds}>
            {NOTICE_KINDS.map(({ kind, label: name, help }) => (
              <li key={kind}>
                <div>
                  <h3>{name}</h3>
                  <p className={styles.help}>{help}</p>
                </div>
                <ToggleSwitch
                  ariaLabel={name}
                  checked={state.kinds[kind]}
                  disabled={busy}
                  id={`desktop-notices-${kind}`}
                  onChange={checked => { void setKind(kind, checked) }}
                />
              </li>
            ))}
          </ul>
        )}

        <div className={styles.actions}>
          {enabled && (
            <button className={styles.secondary} disabled={busy} onClick={() => { void sendTest() }} type='button'>
              Enviar aviso de prueba
            </button>
          )}
        </div>
      </section>

      <p className={styles.note}>La aplicación debe estar abierta. Si la prueba no aparece, permite sus notificaciones en los ajustes del sistema. Cada equipo se activa por separado y solo avisa lo que tu rol puede ver.</p>
    </main>
  )
}

export default function NotificationsSettings () {
  const desktop = useDesktopNotices()
  return desktop.isDesktop ? <DesktopNotices {...desktop} /> : <BrowserNotices />
}

/**
 * Per-device order alerts (Web Push). Permission is per browser, so this page
 * describes THIS device; each register or phone activates its own.
 */
function BrowserNotices () {
  const {
    userConsent, pushNotificationSupported, isSubscribed, loading, error,
    onClickEnablePushNotifications, onClickShowLocalNotification
  } = usePushNotifications() as PushNotificationsApi

  const state: State = !pushNotificationSupported
    ? 'unsupported'
    : userConsent === 'denied'
      ? 'blocked'
      : isSubscribed && userConsent === 'granted' ? 'active' : 'inactive'
  const copy = STATE_COPY[state]

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p>Permite que este dispositivo reciba avisos del navegador.</p>
      </header>

      <section aria-labelledby='device-title' className={styles.card}>
        <div className={styles.row}>
          <div>
            <h2 id='device-title'>Avisos en este dispositivo</h2>
            <p className={styles.help}>{copy.help}</p>
          </div>
          <span className={styles.badge} data-state={state} role='status'>{copy.label}</span>
        </div>

        {error && <p className={styles.error} role='alert'>No se pudieron activar los avisos: {error.message}</p>}

        <div className={styles.actions}>
          {state === 'inactive' && (
            <button disabled={loading} onClick={() => { void onClickEnablePushNotifications() }} type='button'>
              {loading ? 'Activando…' : 'Activar avisos'}
            </button>
          )}
          {state === 'active' && (
            <button
              className={styles.secondary}
              disabled={loading}
              onClick={() => { void onClickShowLocalNotification({ title: 'Prueba de aviso', description: 'Así se ven los avisos en este dispositivo.' }) }}
              type='button'
            >
              Enviar aviso de prueba
            </button>
          )}
        </div>
      </section>

      <p className={styles.note}>Cada caja, computador o celular se activa por separado. Si borras los datos del navegador, vuelve a activarlos.</p>
    </main>
  )
}
