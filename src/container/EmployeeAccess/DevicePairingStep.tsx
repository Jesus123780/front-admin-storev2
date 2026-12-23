'use client'

import { Button, InputHooks } from 'pkg-components'
import React, { type FormEvent, useEffect, useState } from 'react'

import { DevicePairingFailure, normalizePairingCode, pairThisDevice } from '../../utils/session/devicePairing'
import styles from '../invitation/styles.module.css'
import local from './styles.module.css'

interface Props {
  /** Code that came with the QR (URL fragment), if any. */
  initialCode: string | null
  onPaired: () => void
}

/**
 * The store requires paired devices and this one is not: pair it with the code the
 * administrator shows (it may already come with the QR), then the access continues.
 */
export const DevicePairingStep = ({ initialCode, onPaired }: Props) => {
  const [code, setCode] = useState(initialCode ?? '')
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The QR code is read from the URL after mounting.
  useEffect(() => { if (initialCode) {setCode(initialCode)} }, [initialCode])
  const normalized = normalizePairingCode(code)
  const trimmedName = name.trim()
  const nameValid = trimmedName === '' || (trimmedName.length >= 2 && trimmedName.length <= 60)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending || !normalized || !nameValid) {return}
    setPending(true)
    setError(null)
    try {
      await pairThisDevice({ code: normalized, name: trimmedName || undefined })
      onPaired()
    } catch (cause) {
      setError(cause instanceof DevicePairingFailure ? cause.message : 'No fue posible vincular el dispositivo.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form aria-labelledby='pair-step-title' className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
      <p className={local.notice} id='pair-step-title' role='note'>
        Este comercio solo admite dispositivos vinculados. {initialCode
          ? 'El código ya viene con el QR: confirma para vincular este dispositivo y continuar.'
          : 'Pide al administrador el código de vinculación (Configuración › Dispositivos).'}
      </p>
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
        info='Opcional. Ej.: Celular de Ana, Tablet entrada.'
        marginBottom='none'
        maxLength={60}
        name='device-name'
        title='Nombre del dispositivo'
        value={name}
        onChange={event => { setName(event.target.value) }}
      />
      {error && <p className={styles.error} role='alert'>{error}</p>}
      <Button disabled={!normalized || !nameValid} loading={pending} primary type='submit' width='100%'>
        Vincular y continuar
      </Button>
    </form>
  )
}
