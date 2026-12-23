'use client'

import Link from 'next/link'
import { useRegisterDeviceUser } from 'npm-pkg-hook'
import { Button, InputHooks } from 'pkg-components'
import {
 type FormEvent, useContext, useState 
} from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'

import { getDeviceId } from '../../../apollo/getDeviceId'
import { Context } from '../../context/Context'
import { pairHref } from '../../utils/session/devicePairing'
import { loginWithPassword, PasswordLoginError } from '../../utils/session/loginWithPassword'
import { safeNextPath, withNext } from '../../utils/session/nextPath'
import { queueSessionNotice } from '../../utils/session/sessionNotice'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from '../invitation/styles.module.css'
import { passwordChecks } from '../PasswordRecovery/passwordPolicy'
import { PasswordRequirements } from '../PasswordRecovery/PasswordRequirements'

/**
 * Email + password login for employees activated by invitation.
 * The backend verifies the password hash (`POST /api/auth/password`).
 */
export const PasswordLogin = () => {
  const [handleSession] = useSetSession()
  const [handleRegisterDeviceUser] = useRegisterDeviceUser()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [needsPairing, setNeedsPairing] = useState(false)
  const [loading, setLoading] = useState(false)
  const { sendNotification } = useContext(Context)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) {return}

    if (!email.trim() || !password) {
      const message = 'Ingresa tu correo y contraseña.'
      setError(message)
      sendNotification({ title: 'Faltan datos', description: message, backgroundColor: 'warning' })
      return
    }

    setLoading(true)
    setError(null)

    try {
      const { cookies, storeId } = await loginWithPassword({ email, password })
      await handleSession({ cookies })
      // Same as the Google login: lists this device under "Dispositivos". Supplementary: a
      // failure here must not undo a login that already succeeded.
      try {
        const deviceId = await getDeviceId()
        if (deviceId) { await handleRegisterDeviceUser({ deviceId }) }
      } catch {
        // The session is already established.
      }
      queueSessionNotice('login')
      window.location.assign(safeNextPath() ?? (storeId ? '/dashboard' : '/merchant'))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Correo o contraseña incorrectos.'
      setError(message)
      setNeedsPairing(cause instanceof PasswordLoginError && cause.kind === 'DEVICE_NOT_PAIRED')
      const locked = cause instanceof PasswordLoginError && cause.kind.startsWith('LOCKED')
      sendNotification({
        title: locked ? 'Ingreso bloqueado por reintentos' : 'No fue posible iniciar sesión',
        description: message,
        backgroundColor: locked ? 'warning' : 'error'
      })
      setLoading(false)
    }
  }

  const next = safeNextPath()
  const forgotHref = next ? withNext('/forgot-password', next) : '/forgot-password'

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <AuthBackButton />
        <header className={styles.header}>
          <h1>Ingresar</h1>
          <p className={styles.muted}>Usa el correo y la contraseña con los que activaste tu acceso.</p>
        </header>

        <form className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
          <InputHooks
            autoComplete='email'
            marginBottom='none'
            name='email'
            title='Correo electrónico'
            type='email'
            value={email}
            onChange={event => setEmail(event.target.value)}
          />
          <InputHooks
            autoComplete='current-password'
            marginBottom='none'
            name='password'
            title='Contraseña'
            type='password'
            value={password}
            onChange={event => setPassword(event.target.value)}
          />
          <PasswordRequirements
            checks={passwordChecks(password, password).filter(check => check.id !== 'match')}
            title='Tu contraseña debe tener:'
          />

          {error && <p className={styles.error} role='alert'>{error}</p>}
          {needsPairing && (
            <Link className={styles.link} href={pairHref('/login/password')}>Vincular este dispositivo</Link>
          )}

          <Button loading={loading} primary type='submit' width='100%'>
            Ingresar
          </Button>
        </form>

        <Link className={styles.link} href={forgotHref}>¿No tienes contraseña o la olvidaste?</Link>
        <Link className={styles.link} href='/login'>Volver a otras opciones de ingreso</Link>
        <SecurityNote />
      </section>
    </main>
  )
}
