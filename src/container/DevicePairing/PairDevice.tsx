'use client'

import Link from 'next/link'
import { Button, InputHooks } from 'pkg-components'
import React, { type FormEvent, useEffect, useState } from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'

import {
  DevicePairingFailure,
  normalizePairingCode,
  pairingCodeFromHash,
  pairThisDevice,
  safePairReturn
} from '../../utils/session/devicePairing'
import styles from '../invitation/styles.module.css'

/**
 * "Vincular este dispositivo": redeems the single-use code an administrator shows in
 * Configuración › Dispositivos. The code may come in the QR link (URL fragment) or be typed.
 */
export const PairDevice = () => {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [paired, setPaired] = useState<string | null>(null)
  const [returnTo, setReturnTo] = useState('/login')
  /** Sent here from inside the app (signed in, the store requires pairing) rather than from sign-in. */
  const inApp = !/^\/(?:login|invitation)(?:\/|$)/.test(returnTo)

  useEffect(() => {
    const url = new URL(window.location.href)
    setReturnTo(safePairReturn(url.searchParams.get('next')))
    const fromLink = pairingCodeFromHash(url.hash)
    if (fromLink) {setCode(fromLink)}
    // The code leaves the address bar and the history at once.
    if (url.hash) {window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`)}
  }, [])

  const normalized = normalizePairingCode(code)
  const trimmedName = name.trim()
  const nameValid = trimmedName === '' || (trimmedName.length >= 2 && trimmedName.length <= 60)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending || !normalized || !nameValid) {return}
    setPending(true)
    setError(null)
    try {
      const device = await pairThisDevice({ code: normalized, name: trimmedName || undefined })
      setCode('')
      setPaired(device.name)
    } catch (cause) {
      setError(cause instanceof DevicePairingFailure ? cause.message : 'No fue posible vincular el dispositivo.')
    } finally {
      setPending(false)
    }
  }

  if (paired) {
    return (
      <main className={styles.page}>
        <section className={styles.card} aria-live='polite'>
          <header className={styles.header}>
            <h1>Dispositivo vinculado</h1>
            <p className={styles.muted}>«{paired}» ya puede ingresar al comercio. Si un administrador lo revoca, deberá vincularse de nuevo.</p>
          </header>
          <Button onClick={() => { window.location.assign(returnTo) }} primary type='button' width='100%'>{inApp ? 'Continuar' : 'Continuar al ingreso'}</Button>
        </section>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <AuthBackButton />
        <header className={styles.header}>
          <h1>Vincular este dispositivo</h1>
          <p className={styles.muted}>
            Un administrador genera el código en Configuración › Dispositivos. Vence en 10 minutos y sirve una sola vez.
          </p>
        </header>

        <form className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
          <InputHooks
            autoComplete='off'
            error={code !== '' && !normalized ? 'El código tiene 8 letras y números.' : undefined}
            marginBottom='none'
            maxLength={9}
            name='pairing-code'
            title='Código de vinculación'
            value={code}
            onChange={event => { setCode(event.target.value.toUpperCase()) }}
          />
          <InputHooks
            autoComplete='off'
            error={nameValid ? undefined : 'Entre 2 y 60 caracteres.'}
            info='Opcional. Ej.: Tablet entrada, Caja 2. Si lo dejas vacío usamos el navegador y el sistema.'
            marginBottom='none'
            maxLength={60}
            name='device-name'
            title='Nombre del dispositivo'
            value={name}
            onChange={event => { setName(event.target.value) }}
          />

          {error && <p className={styles.error} role='alert'>{error}</p>}

          <Button disabled={!normalized || !nameValid} loading={pending} primary type='submit' width='100%'>
            Vincular
          </Button>
        </form>

        <Link className={styles.link} href={inApp ? '/login' : returnTo}>{inApp ? 'Ingresar a otro de mis comercios' : 'Volver al ingreso'}</Link>
        <SecurityNote />
      </section>
    </main>
  )
}
