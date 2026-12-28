'use client'

import Link from 'next/link'
import { Button, InputHooks } from 'pkg-components'
import {
 type FormEvent, useEffect, useState 
} from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'

import { safeNextPath, withNext } from '../../utils/session/nextPath'
import {
 fetchRecoveryOptions, type RecoveryOptions, requestPasswordReset 
} from '../../utils/session/passwordReset'
import styles from '../invitation/styles.module.css'
import { AuthNextSteps } from './AuthNextSteps'
import local from './ForgotPassword.module.css'
import { WhatsappRecovery } from './WhatsappRecovery'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

type Method = 'whatsapp' | 'email'

/**
 * Create or recover the password. WhatsApp code by default; the e-mail link
 * is offered only when the backend has a real e-mail provider configured.
 */
export const ForgotPassword = () => {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const next = safeNextPath()
  const [options, setOptions] = useState<RecoveryOptions>({ email: false, whatsapp: true })
  const [method, setMethod] = useState<Method>('whatsapp')

  useEffect(() => {
    let active = true
    void fetchRecoveryOptions().then(value => { if (active) {setOptions(value)} })
    return () => { active = false }
  }, [])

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
        <AuthBackButton />
        <header className={styles.header}>
          <h1>Crear o recuperar contraseña</h1>
          <p className={styles.muted}>
            {method === 'whatsapp'
              ? 'Si trabajas en un comercio, te enviaremos un código al WhatsApp que registró para ti. Sirve también si entraste con Google y aún no tienes contraseña.'
              : 'Te enviaremos un enlace de un solo uso, válido por 30 minutos.'}
          </p>
        </header>

        {/* Owners do not recover by WhatsApp: told before they try, for every address alike. */}
        {!sent && (
          <aside aria-labelledby='forgot-owner' className={local.owner}>
            <h2 className={local.owner_title} id='forgot-owner'>¿Eres el propietario?</h2>
            <p className={styles.muted}>Entra con Google. Después puedes crear tu contraseña en Configuración → Mi perfil.</p>
            <Link className={styles.link} href={next ? withNext('/login', next) : '/login'}>Entrar con Google</Link>
          </aside>
        )}

        {method === 'whatsapp' && <WhatsappRecovery emailLink={options.email} next={next} />}

        {method === 'email' && (sent ? (
          <>
            <p className={styles.muted} role='status'>{sent} Revisa tu bandeja de entrada y la carpeta de spam.</p>
            <p className={styles.muted}>Cuando hayas creado tu nueva contraseña desde el correo, vuelve aquí e ingresa:</p>
            <AuthNextSteps next={next} />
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
        ))}

        {options.email && !sent && (
          <button className={styles.link} type='button' onClick={() => setMethod(value => value === 'whatsapp' ? 'email' : 'whatsapp')}>
            {method === 'whatsapp' ? 'Prefiero recibir un enlace por correo' : 'Prefiero recibir un código por WhatsApp'}
          </button>
        )}
        {!sent && <Link className={styles.link} href={loginHref}>Ya tengo contraseña</Link>}
        <SecurityNote
          description={method === 'whatsapp'
            ? 'El código llega solo al WhatsApp que el comercio registró para tu cuenta, vence en 5 minutos y sirve una sola vez.'
            : 'El enlace llega solo a tu correo registrado, vence en 30 minutos y sirve una sola vez.'}
          items={[method === 'whatsapp' ? 'Código de un solo uso' : 'Enlace de un solo uso', 'Contraseña protegida']}
        />
      </section>
    </main>
  )
}
