'use client'

import Link from 'next/link'
import { Button } from 'pkg-components'
import {
 type FormEvent, useEffect, useState 
} from 'react'

import { safeNextPath, withNext } from '../../utils/session/nextPath'
import { checkResetToken, resetPassword } from '../../utils/session/passwordReset'
import styles from '../invitation/styles.module.css'
import { PasswordFields } from './PasswordFields'
import { isSubmittable } from './passwordPolicy'

type Status = 'checking' | 'invalid' | 'ready' | 'done'

/**
 * Sets a new password from the emailed link. Every open session is revoked
 * by the backend, so the user signs in again (keeping the invitation `next`).
 */
export const ResetPassword = ({ token }: { token: string }) => {
  const [status, setStatus] = useState<Status>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const next = safeNextPath()

  useEffect(() => {
    let active = true
    void checkResetToken(token).then(valid => {
      if (active) {setStatus(valid ? 'ready' : 'invalid')}
    })
    return () => { active = false }
  }, [token])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) {return}
    if (!isSubmittable(password, confirm)) {
      setError('Revisa los requisitos de la contraseña.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await resetPassword(token, password)
      setStatus('done')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible actualizar la contraseña.')
    } finally {
      setLoading(false)
    }
  }

  const loginHref = next ? withNext('/login/password', next) : '/login/password'
  const forgotHref = next ? withNext('/forgot-password', next) : '/forgot-password'

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <header className={styles.header}>
          <h1>Nueva contraseña</h1>
          {status === 'ready' && <p className={styles.muted}>Elige una contraseña segura que no uses en otros sitios.</p>}
        </header>

        {status === 'checking' && <p className={styles.muted} role='status'>Validando enlace…</p>}

        {status === 'invalid' && (
          <>
            <p className={styles.error} role='alert'>El enlace no es válido, ya se usó o venció.</p>
            <Link className={styles.primary_link} href={forgotHref}>Solicitar un enlace nuevo</Link>
          </>
        )}

        {status === 'ready' && (
          <form className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
            <PasswordFields
              confirm={confirm}
              disabled={loading}
              password={password}
              onConfirmChange={setConfirm}
              onPasswordChange={setPassword}
            />
            {error && <p className={styles.error} role='alert'>{error}</p>}
            <Button disabled={!isSubmittable(password, confirm)} loading={loading} primary type='submit' width='100%'>
              Guardar contraseña
            </Button>
          </form>
        )}

        {status === 'done' && (
          <>
            <p className={styles.muted} role='status'>
              Contraseña actualizada. Por seguridad cerramos tus sesiones abiertas; ingresa de nuevo{next ? ' para continuar con tu invitación' : ''}.
            </p>
            <Link className={styles.primary_link} href={loginHref}>Ingresar</Link>
          </>
        )}
      </section>
    </main>
  )
}
