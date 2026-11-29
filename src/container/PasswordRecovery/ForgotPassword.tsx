'use client'

import Link from 'next/link'
import { Button, InputHooks } from 'pkg-components'
import { type FormEvent, useState } from 'react'

import { safeNextPath, withNext } from '../../utils/session/nextPath'
import { requestPasswordReset } from '../../utils/session/passwordReset'
import styles from '../invitation/styles.module.css'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Requests a link to create (Google-only accounts) or reset the password.
 * The answer is identical whether the email exists or not.
 */
export const ForgotPassword = () => {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const next = safeNextPath()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) {return}
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Ingresa un correo válido.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      setSent(await requestPasswordReset(email, next))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos procesar la solicitud.')
    } finally {
      setLoading(false)
    }
  }

  const loginHref = next ? withNext('/login/password', next) : '/login/password'

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <header className={styles.header}>
          <h1>Crear o recuperar contraseña</h1>
          <p className={styles.muted}>
            Te enviaremos un enlace de un solo uso, válido por 30 minutos. Sirve también si entraste con Google y aún no tienes contraseña.
          </p>
        </header>

        {sent ? (
          <>
            <p className={styles.muted} role='status'>{sent} Revisa tu bandeja de entrada y la carpeta de spam.</p>
            <Link className={styles.primary_link} href={loginHref}>Volver a ingresar</Link>
          </>
        ) : (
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
            {error && <p className={styles.error} role='alert'>{error}</p>}
            <Button loading={loading} primary type='submit' width='100%'>
              Enviar enlace
            </Button>
          </form>
        )}

        <Link className={styles.link} href={loginHref}>Ya tengo contraseña</Link>
      </section>
    </main>
  )
}
