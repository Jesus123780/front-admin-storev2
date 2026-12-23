'use client'

import Link from 'next/link'
import {
 getDateFormatter, useAcceptInvitation, useInvitationPreview 
} from 'npm-pkg-hook'
import {
 Button, InputHooks, Loading
} from 'pkg-components'
import {
 type FormEvent, useEffect, useState
} from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'
import { BRAND_NAME } from '@/utils/brand'

import { loginWithPassword } from '../../utils/session/loginWithPassword'
import { withNext } from '../../utils/session/nextPath'
import { queueSessionNotice } from '../../utils/session/sessionNotice'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from './styles.module.css'

const formatDate = (value?: string | null): string =>
  getDateFormatter().formatLongDate(value, { time: true })

interface BlockedMessage {
  title: string
  /** Qué ocurrió y por qué no se puede continuar. */
  body: string
  /** Qué puede hacer ahora la persona. */
  next: string
}

export const MESSAGES: Record<'ACCEPTED' | 'EXPIRED' | 'INVALID' | 'UNREACHABLE', BlockedMessage> = {
  ACCEPTED: {
    title: 'Esta invitación ya se usó',
    body: 'Tu acceso al comercio ya está activo; el enlace solo sirve una vez.',
    next: 'Inicia sesión con tu cuenta para entrar.'
  },
  EXPIRED: {
    title: 'Esta invitación venció',
    body: 'Por seguridad, las invitaciones tienen fecha límite y esta ya pasó.',
    next: 'Pide al administrador del comercio que te reenvíe la invitación.'
  },
  INVALID: {
    title: 'Este enlace no es válido',
    body: 'El enlace está incompleto, se modificó o la invitación fue cancelada.',
    next: 'Pide al administrador del comercio una nueva invitación.'
  },
  UNREACHABLE: {
    title: 'No pudimos revisar la invitación',
    body: 'No hay conexión con el servidor del comercio en este momento.',
    next: 'Revisa la conexión e inténtalo de nuevo. Tu invitación no se ha perdido.'
  }
}

/** Sin respuesta del servidor (red caída), a diferencia de un rechazo de la invitación. */
const isUnreachable = (cause: unknown): boolean => {
  if (!cause) {return false}
  const graphQLErrors = (cause as { graphQLErrors?: unknown[] }).graphQLErrors
  return !Array.isArray(graphQLErrors) || graphQLErrors.length === 0
}

/** Cookie legible de la sesión del POS (las de autenticación son HttpOnly). */
const hasStoreSession = (): boolean =>
  typeof document !== 'undefined' && /(?:^|;\s*)merchant=[^;]+/.test(document.cookie)

const errorText = (cause: unknown): string =>
  (cause as { graphQLErrors?: Array<{ message?: string }> })?.graphQLErrors?.[0]?.message ??
  (cause instanceof Error ? cause.message : 'No fue posible activar tu acceso.')

/**
 * Public page reached from the invitation link (email or WhatsApp).
 *
 *  - No account yet: the person creates a password (or continues with Google).
 *  - Existing account, signed in as that account: accept with one click.
 *  - Existing account, not signed in: sign in with that account and come back.
 *    We never ask for a password the person may never have created
 *    (e.g. accounts created with Google).
 */
export const Invitation = ({ token }: { token: string }) => {
  const { preview, loading, error, refetch } = useInvitationPreview(token)
  const { accept, loading: accepting } = useAcceptInvitation()
  const [handleSession] = useSetSession()
  // Tras montar: la cookie no existe en el render del servidor.
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => { setSignedIn(hasStoreSession()) }, [])

  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  // El preview es network-only sin notifyOnNetworkStatusChange: `loading` no
  // vuelve a true al reintentar, así que el reintento lleva su propio estado.
  const [retrying, setRetrying] = useState(false)

  const busy = accepting || signingIn
  const here = `/invitation/${encodeURIComponent(token)}`

  const retry = () => {
    if (retrying) {return}
    setRetrying(true)
    // Si la red sigue caída el rechazo se absorbe: el estado UNREACHABLE se mantiene.
    refetch()
      .catch(() => undefined)
      .finally(() => { setRetrying(false) })
  }

  /** Opens the inviting store right after accepting. */
  const enterStore = async (idStore: string) => {
    await handleSession({
      cookies: [
        { name: 'restaurant', value: idStore },
        { name: 'merchant', value: idStore }
      ]
    })
    window.location.assign('/dashboard')
  }

  const acceptWithSession = async () => {
    if (busy) {return}
    setFormError(null)
    try {
      const result = await accept(token, null, null)
      setSigningIn(true)
      await enterStore(result.idStore)
    } catch (cause) {
      setFormError(errorText(cause))
      setSigningIn(false)
    }
  }

  const createAccount = async (event: FormEvent) => {
    event.preventDefault()
    if (!preview || busy) {return}

    if (password.length < 8) {
      setFormError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (password !== confirm) {
      setFormError('Las contraseñas no coinciden.')
      return
    }

    setFormError(null)

    try {
      const result = await accept(token, password, name.trim() || preview.employeeName)
      setSigningIn(true)
      const { cookies } = await loginWithPassword({ email: result.email, password, idStore: result.idStore })
      await handleSession({ cookies })
      queueSessionNotice('login')
      window.location.assign('/dashboard')
    } catch (cause) {
      setFormError(errorText(cause))
      setSigningIn(false)
    }
  }

  if (loading) {
    return (
      <main className={styles.page}>
        <section className={styles.card} aria-busy='true'>
          <AuthBackButton />
          <Loading />
          <p className={styles.muted}>Validando invitación…</p>
        </section>
      </main>
    )
  }

  const unreachable = isUnreachable(error)
  const blocked: BlockedMessage | undefined = unreachable
    ? MESSAGES.UNREACHABLE
    : !preview || error
      ? MESSAGES.INVALID
      : MESSAGES[preview.status as keyof typeof MESSAGES]

  if (blocked || !preview) {
    const message = blocked ?? MESSAGES.INVALID
    return (
      <main className={styles.page}>
        <section aria-labelledby='invitation-blocked-title' className={styles.card}>
          <AuthBackButton fallbackHref={signedIn ? '/dashboard' : '/login'} />
          <header className={styles.header} role='alert'>
            <h1 id='invitation-blocked-title'>{message.title}</h1>
            <p className={styles.muted}>{message.body}</p>
          </header>
          <p className={styles.next}>{message.next}</p>
          <div className={styles.form}>
            {unreachable && (
              <Button
                disabled={retrying}
                loading={retrying}
                primary
                type='button'
                width='100%'
                onClick={retry}
              >
                {retrying ? 'Revisando…' : 'Intentar de nuevo'}
              </Button>
            )}
            {signedIn
              ? <Link className={unreachable ? styles.link : styles.primary_link} href='/dashboard'>Ir al inicio</Link>
              : <Link className={unreachable ? styles.link : styles.primary_link} href='/login'>Ir a iniciar sesión</Link>}
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <AuthBackButton />
        <header className={styles.header}>
          <h1>Únete a {preview.storeName}</h1>
          <p className={styles.muted}>
            {preview.employeeName ? `Hola ${preview.employeeName}, ` : ''}te invitaron a trabajar en {BRAND_NAME}.
          </p>
        </header>

        <dl className={styles.summary}>
          <dt>Comercio</dt><dd>{preview.storeName}</dd>
          <dt>Rol</dt><dd>{preview.roleName}</dd>
          <dt>Correo</dt><dd>{preview.email}</dd>
          <dt>Vence</dt><dd>{formatDate(preview.expiresAt)}</dd>
        </dl>

        {/* Existing account, signed in as that account */}
        {preview.accountExists && preview.sessionMatches && (
          <div className={styles.form}>
            <p className={styles.muted}>
              Iniciaste sesión como <strong>{preview.email}</strong>. Acepta para empezar a trabajar en {preview.storeName}.
            </p>
            {formError && <p className={styles.error} role='alert'>{formError}</p>}
            <Button loading={busy} primary type='button' width='100%' onClick={() => { void acceptWithSession() }}>
              Aceptar invitación
            </Button>
          </div>
        )}

        {/* Existing account, not signed in with it */}
        {preview.accountExists && !preview.sessionMatches && (
          <div className={styles.form}>
            <p className={styles.muted}>
              Ya tienes una cuenta con <strong>{preview.email}</strong>. Inicia sesión con esa cuenta
              (con Google o con tu contraseña) y volverás aquí para aceptar la invitación.
            </p>
            <Link className={styles.primary_link} href={withNext('/login', here)}>
              Iniciar sesión para aceptar
            </Link>
            <Link className={styles.link} href={withNext('/login/password', here)}>
              Ingresar con correo y contraseña
            </Link>
            <Link className={styles.link} href={withNext('/forgot-password', here)}>
              ¿No tienes contraseña o la olvidaste?
            </Link>
          </div>
        )}

        {/* New account */}
        {!preview.accountExists && (
          <form className={styles.form} noValidate onSubmit={event => { void createAccount(event) }}>
            <p className={styles.muted}>Crea una contraseña para ingresar a {preview.storeName}.</p>

            <InputHooks
              autoComplete='name'
              marginBottom='none'
              name='name'
              title='Tu nombre'
              value={name || preview.employeeName}
              onChange={event => setName(event.target.value)}
            />
            <InputHooks
              autoComplete='new-password'
              marginBottom='none'
              name='password'
              title='Contraseña (mín. 8 caracteres)'
              type='password'
              value={password}
              onChange={event => setPassword(event.target.value)}
            />
            <InputHooks
              autoComplete='new-password'
              marginBottom='none'
              name='confirm'
              title='Repite la contraseña'
              type='password'
              value={confirm}
              onChange={event => setConfirm(event.target.value)}
            />

            {formError && <p className={styles.error} role='alert'>{formError}</p>}

            <Button loading={busy} primary type='submit' width='100%'>
              Crear cuenta y aceptar
            </Button>

            <Link className={styles.link} href={withNext('/login', here)}>
              Prefiero continuar con Google
            </Link>
          </form>
        )}
        <SecurityNote items={['Invitación de un solo uso', 'Contraseña protegida']} />
      </section>
    </main>
  )
}
