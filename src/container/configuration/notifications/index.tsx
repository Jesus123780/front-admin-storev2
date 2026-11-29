'use client'

import { usePushNotifications } from 'npm-pkg-hook'
import React from 'react'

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

/**
 * Per-device order alerts (Web Push). Permission is per browser, so this page
 * describes THIS device; each register or phone activates its own.
 */
export default function NotificationsSettings () {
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
        <h1>Notificaciones</h1>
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
