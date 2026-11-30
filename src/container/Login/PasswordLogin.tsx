'use client'

import Link from 'next/link'
import { Button, InputHooks } from 'pkg-components'
import { type FormEvent, useState } from 'react'

import { loginWithPassword } from '../../utils/session/loginWithPassword'
import { safeNextPath, withNext } from '../../utils/session/nextPath'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from '../invitation/styles.module.css'

/**
 * Email + password login for employees activated by invitation.
 * The backend verifies the password hash (`POST /api/auth/password`).
 */
export const PasswordLogin = () => {
  const [handleSession] = useSetSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) {return}

    if (!email.trim() || !password) {
      setError('Ingresa tu correo y contraseña.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const { cookies, storeId } = await loginWithPassword({ email, password })
      await handleSession({ cookies })
      window.location.assign(safeNextPath() ?? (storeId ? '/dashboard' : '/merchant'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Correo o contraseña incorrectos.')
      setLoading(false)
    }
  }

  const next = safeNextPath()
  const forgotHref = next ? withNext('/forgot-password', next) : '/forgot-password'

  return (
    <main className={styles.page}>
      <section className={styles.card}>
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

          {error && <p className={styles.error} role='alert'>{error}</p>}

          <Button loading={loading} primary type='submit' width='100%'>
            Ingresar
          </Button>
        </form>

        <Link className={styles.link} href={forgotHref}>¿No tienes contraseña o la olvidaste?</Link>
        <Link className={styles.link} href='/login'>Volver a otras opciones de ingreso</Link>
      </section>
    </main>
  )
}
